const STORE_KEY = 'lbgSourceWeekV2';
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = msg.tabId || sender.tab?.id;
  if (!tabId) { sendResponse({ok:false,error:'Không xác định được tab hiện tại.'}); return; }
  (async () => {
    if (msg.action === 'capture') {
      const result = await chrome.scripting.executeScript({target:{tabId}, world:'MAIN', func:pageWork, args:['capture', null]});
      const data = result?.[0]?.result;
      if (!data?.ok) throw new Error(data?.error || 'Không đọc được dữ liệu nguồn.');
      await chrome.storage.local.set({[STORE_KEY]:data.pack});
      sendResponse({ok:true,report:data.report});
    } else if (msg.action === 'apply') {
      const saved = await chrome.storage.local.get(STORE_KEY);
      if (!saved[STORE_KEY]) throw new Error('Chưa lưu dữ liệu tuần nguồn. Hãy mở tuần nguồn và bấm lấy dữ liệu trước.');
      const result = await chrome.scripting.executeScript({target:{tabId}, world:'MAIN', func:pageWork, args:['apply', saved[STORE_KEY]]});
      const data = result?.[0]?.result;
      if (!data?.ok) throw new Error(data?.error || 'Không điền được dữ liệu.');
      sendResponse({ok:true,report:data.report});
    } else if (msg.action === 'importEml') {
      if (!Array.isArray(msg.schedule) || !msg.schedule.length) throw new Error('Không có tiết nào trong thời khóa biểu để điền.');
      const result = await chrome.scripting.executeScript({target:{tabId}, world:'MAIN', func:importEmailSchedule, args:[msg.schedule]});
      const data = result?.[0]?.result;
      if (!data?.ok) throw new Error(data?.error || 'Không điền được thời khóa biểu.');
      sendResponse({ok:true,report:data.report});
    } else if (msg.action === 'clear') {
      await chrome.storage.local.remove(STORE_KEY); sendResponse({ok:true,report:'Đã xóa dữ liệu nguồn lưu cục bộ.'});
    } else if (msg.action === 'diagnose') {
      const result = await chrome.scripting.executeScript({target:{tabId}, world:'MAIN', func:pageWork, args:['diagnose', null]});
      sendResponse({ok:true,report:result?.[0]?.result?.report || 'Không có kết quả kiểm tra.'});
    }
  })().catch(e => sendResponse({ok:false,error:String(e?.message || e)}));
  return true;
});

function pageWork(action, sourcePack) {
  const GRID_ID = 'ctl00_ContentPlaceHolder1_ctl00_RadGrid1';
  const grid = document.getElementById(GRID_ID);
  if (!grid) return {ok:false,error:'Không tìm thấy bảng lịch báo giảng. Hãy mở đúng trang Khai báo lịch báo giảng.'};
  const rows = [...grid.querySelectorAll('tr')].filter(tr => tr.querySelector('input[id*="_rcbCongViecThucHien_Input"]') && tr.querySelectorAll('input[id],textarea[id],select[id]').length > 5);
  const findInput = (tr, suffix) => [...tr.querySelectorAll('input,textarea,select')].find(el => el.id && el.id.includes(suffix));
  const combo = (input) => { try { return input && typeof window.$find === 'function' ? window.$find(input.id.replace(/_Input$/, '')) : null; } catch(e) { return null; } };
  const text = (tr, suffix) => { const el=findInput(tr,suffix+'_Input'); const c=combo(el); return String(c?.get_text?.() ?? el?.value ?? '').trim(); };
  const headers = [...grid.querySelectorAll('tr')].filter(tr => /Bài dạy/i.test(tr.innerText||'') && /Kiểu giảng dạy/i.test(tr.innerText||''));
  let lessonIndex = -1;
  if (headers.length) {
    const cells=[...headers[0].querySelectorAll(':scope > th, :scope > td')];
    lessonIndex=cells.findIndex(c=>/Bài dạy/i.test(c.innerText||''));
  }
  const directCells = tr => [...tr.children].filter(el=>el.tagName==='TD'||el.tagName==='TH');
  const lessonCell = tr => lessonIndex>=0 ? directCells(tr)[lessonIndex] || null : null;
  const lessonValue = tr => {
    const cell=lessonCell(tr); if(!cell) return '';
    const el=cell.querySelector('textarea,input:not([type=hidden]),select,[contenteditable="true"]');
    if(el) return String(el.value ?? el.innerText ?? '').trim();
    const ci=cell.querySelector('input[id$="_Input"]'); const c=combo(ci);
    if(c?.get_text) return String(c.get_text()).trim();
    return (cell.innerText||'').replace(/\s+/g,' ').trim();
  };
  const snapshot=(tr,index)=>({index, type:text(tr,'_rcbCongViecThucHien'), subject:text(tr,'_rcbMonHoc'), classText:text(tr,'_rcbLopHocs')||text(tr,'_rcbLopHoc'), lesson:lessonValue(tr), ppct:findInput(tr,'_txtTietTheoPPCT')?.value||''});
  if(action==='diagnose') {
    const sample=rows.slice(0,6).map((tr,i)=>({row:i+1, ids:[...tr.querySelectorAll('input,textarea,select')].map(e=>e.id).filter(Boolean), cells:directCells(tr).map((c,j)=>`${j}:${(c.innerText||'').replace(/\s+/g,' ').trim().slice(0,80)}`)}));
    return {ok:true,report:`Số bản ghi thực tế: ${rows.length} (đã loại dòng phụ)\nCột Bài dạy nhận diện: ${lessonIndex>=0?lessonIndex:'CHƯA NHẬN DIỆN'}\n\nMẫu cấu trúc 6 dòng đầu:\n${JSON.stringify(sample,null,2).slice(0,7000)}`};
  }
  if(!rows.length) return {ok:false,error:'Không tìm thấy dòng dữ liệu.'};
  if(action==='capture') {
    const data=rows.map(snapshot); const usable=data.filter(r=>r.subject||r.classText||r.lesson);
    return {ok:true,pack:{savedAt:new Date().toISOString(),url:location.href,rowCount:rows.length,lessonIndex,rows:data},report:`Đã lấy dữ liệu nguồn trong ngữ cảnh trang.\nSố bản ghi thực tế (đã loại dòng phụ): ${rows.length}\nDòng có môn/lớp/bài dạy: ${usable.length}\nBài dạy: ${lessonIndex>=0?'đã tìm được cột số '+lessonIndex:'chưa nhận diện; sẽ không tự ghi Bài dạy'}\nPPCT chỉ dùng đối chiếu, không sao chép.`};
  }
  if(action==='apply') {
    if(!sourcePack?.rows) return {ok:false,error:'Dữ liệu nguồn không hợp lệ.'};
    if(rows.length!==sourcePack.rows.length) return {ok:false,error:`DỪNG AN TOÀN: nguồn ${sourcePack.rows.length} dòng, đích ${rows.length} dòng. Không điền.`};
    const setCombo=(tr,suffix,wanted)=>{
      if(!wanted) return {ok:true,skip:true};
      const input=findInput(tr,suffix+'_Input'); if(!input) return {ok:false,reason:'Không tìm thấy ô '+suffix};
      const c=combo(input); if(!c) return {ok:false,reason:'Không truy cập được Telerik '+suffix};
      try {
        const item=c.findItemByText?.(wanted);
        if(item?.select) { item.select(); c.commitChanges?.(); return {ok:true}; }
        if(c.set_text) { c.set_text(wanted); input.dispatchEvent(new Event('change',{bubbles:true})); return {ok:true,warning:'Đã đặt chữ, cần xác minh lựa chọn'}; }
      } catch(e) { return {ok:false,reason:String(e.message||e)}; }
      return {ok:false,reason:'Không có API chọn mục'};
    };
    const setClass=(tr,wanted)=>{
      if(!wanted) return {ok:true,skip:true};
      const input=findInput(tr,'_rcbLopHocs_Input'); const c=combo(input);
      if(c?.get_items) {
        const wantedList=wanted.split(/[,;\n]+/).map(s=>s.trim()).filter(Boolean); const items=c.get_items(); const found=[];
        for(let i=0;i<items.get_count();i++) { const it=items.getItem(i); const yes=wantedList.includes(it.get_text().trim()); if(yes) found.push(it.get_text().trim()); if(it.set_checked) it.set_checked(yes); }
        if(found.length) { c.repaint?.(); c.commitChanges?.(); return {ok:true}; }
      }
      const single=setCombo(tr,'_rcbLopHoc',wanted); return single.ok?single:{ok:false,reason:'Không thể chọn lớp bằng danh sách lớp hiện có'};
    };
    const setLesson=(tr,value)=>{
      if(!value || lessonIndex<0) return {ok:!value,reason:value?'Chưa nhận diện được cột Bài dạy':''};
      const cell=lessonCell(tr); if(!cell) return {ok:false,reason:'Không tìm thấy ô Bài dạy'};
      const el=cell.querySelector('textarea,input:not([type=hidden]),select,[contenteditable="true"]');
      if(!el) { const ci=cell.querySelector('input[id$="_Input"]'); const c=combo(ci); const it=c?.findItemByText?.(value); if(it?.select){it.select();return {ok:true};} return {ok:false,reason:'Ô Bài dạy không có điều khiển chỉnh sửa; bỏ qua để tránh ghi đè nội dung tĩnh'}; }
      if(el.tagName==='SELECT'){const opt=[...el.options].find(o=>o.text.trim()===value||o.value===value);if(!opt)return {ok:false,reason:'Không có lựa chọn tương ứng'};el.value=opt.value;} else if(el.isContentEditable)el.innerText=value; else el.value=value;
      el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return {ok:true};
    };
    const report=[];
    rows.forEach((tr,i)=>{
      const s=sourcePack.rows[i]; if(!s||!(s.subject||s.classText||s.lesson)) return;
      const results=[['Kiểu giảng dạy',setCombo(tr,'_rcbCongViecThucHien','Lên lớp')]];
      if(s.subject) results.push(['Môn học',setCombo(tr,'_rcbMonHoc',s.subject)]);
      if(s.classText) results.push(['Lớp học',setClass(tr,s.classText)]);
      if(s.lesson) results.push(['Bài dạy',setLesson(tr,s.lesson)]);
      results.push(['GV xác nhận',setCombo(tr,'_rcbTrangThaiGV','Hoàn thành')]);
      const bad=results.filter(x=>!x[1].ok); report.push(`Dòng ${i+1}: ${bad.length?'CẦN KIỂM TRA — '+bad.map(x=>x[0]+': '+x[1].reason).join('; '):'đã thao tác; cần kiểm tra hiển thị'}`);
    });
    return {ok:true,report:`Đã xử lý ${report.length} dòng nguồn có dữ liệu.\n\n${report.slice(0,25).join('\n')}${report.length>25?'\n…':''}\n\nCHƯA LƯU. Kiểm tra trực tiếp từng ô trước khi tự bấm Lưu.`};
  }
  return {ok:false,error:'Thao tác không hợp lệ.'};
}


// Điền TKB email theo đúng cách xác định dòng của add-in cũ.
// Mỗi ngày có 10 dòng: 5 sáng + 5 chiều. Không dò ngày/tháng trên trang.
// Giữ nguyên cách chọn lớp nhiều lựa chọn rcbLopHocs của bản cũ.
function importEmailSchedule(schedule) {
  const output=[]; let failed=0;
  const norm=s=>(s||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
  const findControl=(row,suffix)=>{
    const el=row.querySelector(`[id$="_${suffix}"]`);
    return el&&typeof window.$find==='function'?window.$find(el.id):null;
  };
  const setSingle=(cb,label)=>{
    if(!cb)return 'KHÔNG TÌM THẤY ĐIỀU KHIỂN';
    const current=norm(cb.get_selectedItem?.()?.get_text?.()||'');
    if(current===label)return 'Đã đúng';
    if(current)return 'XUNG ĐỘT: đang là '+current;
    const items=cb.get_items?.(),count=items?.get_count?.()??0;let item=null;
    for(let i=0;i<count;i++){const x=items.getItem(i);if(norm(x.get_text?.())===label){item=x;break;}}
    if(!item)return 'KHÔNG CÓ MỤC: '+label;
    cb.trackChanges?.();item.select();cb.commitChanges?.();return 'Đã điền';
  };
  const setClass=(cb,label)=>{
    if(!cb)return 'KHÔNG TÌM THẤY ĐIỀU KHIỂN';
    const checked=cb.get_checkedItems?.()||[];
    const names=Array.from(checked).map(x=>norm(x.get_text?.()));
    if(names.includes(label))return 'Đã đúng';
    if(names.length)return 'XUNG ĐỘT: đang chọn '+names.join(', ');
    const items=cb.get_items?.(),count=items?.get_count?.()??0;let item=null;
    for(let i=0;i<count;i++){const x=items.getItem(i);if(norm(x.get_text?.())===label){item=x;break;}}
    if(!item)return 'KHÔNG CÓ LỚP: '+label;
    cb.trackChanges?.();item.set_checked(true);cb.commitChanges?.();return 'Đã điền';
  };
  for(const e of schedule){
    const day=Number(String(e.thu||'').match(/[2-7]/)?.[0]);
    const period=Number(e.tiet);
    const session=norm(e.buoi).toLowerCase();
    if(!day||period<1||period>5||!['sang','chieu'].some(x=>session.normalize('NFD').replace(/[\u0300-\u036f]/g,'').startsWith(x))){
      output.push({dong:'—',lop:e.lop,mon:e.monHoc,kq:'DỮ LIỆU THỨ/BUỔI/TIẾT KHÔNG HỢP LỆ'});failed++;continue;
    }
    const isAfternoon=session.normalize('NFD').replace(/[\u0300-\u036f]/g,'').startsWith('chieu');
    const rowIndex=(day-2)*10+(isAfternoon?5:0)+period-1;
    const row=document.getElementById('ctl00_ContentPlaceHolder1_ctl00_RadGrid1_ctl00__'+rowIndex);
    if(!row){output.push({dong:rowIndex+1,lop:e.lop,mon:e.monHoc,kq:'KHÔNG TÌM THẤY DÒNG'});failed++;continue;}
    const mode=setSingle(findControl(row,'rcbCongViecThucHien'),'Lên lớp');
    const subject=setSingle(findControl(row,'rcbMonHoc'),e.monHoc);
    const cls=setClass(findControl(row,'rcbLopHocs'),e.lop);
    if([mode,subject,cls].some(x=>/XUNG ĐỘT|KHÔNG/.test(x)))failed++;
    output.push({dong:rowIndex+1,buoi:e.buoi,tiet:period,lop:e.lop,mon:e.monHoc,congviec:mode,mon_kq:subject,lop_kq:cls});
  }
  const lines=[`Hoàn tất xử lý ${schedule.length} tiết.`,`Điền thành công: ${schedule.length-failed}`,`Cần kiểm tra/bỏ qua: ${failed}`,'','CHI TIẾT:'];
  output.forEach(r=>lines.push(`Dòng ${r.dong} | ${r.buoi||''} tiết ${r.tiet||''} | ${r.lop||''} | ${r.mon||''}\n  Công việc: ${r.congviec||r.kq||''}; Môn: ${r.mon_kq||''}; Lớp: ${r.lop_kq||''}`));
  lines.push('','CHƯA LƯU. Hãy kiểm tra trên trang rồi tự bấm Ghi/Lưu nếu đúng.');
  return {ok:true,report:lines.join('\n')};
}
