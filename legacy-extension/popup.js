const $=s=>document.querySelector(s);
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));$('#sdb').classList.toggle('hidden',b.dataset.tab!=='sdb');$('#lbg').classList.toggle('hidden',b.dataset.tab!=='lbg')}));
async function activeTab(){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id)throw new Error('Không xác định được tab hiện tại.');if(!String(tab.url||'').startsWith('https://truong.dongnai.edu.vn/'))throw new Error('Hãy mở trang truong.dongnai.edu.vn trước khi sử dụng.');return tab}
$('#sdb-run').addEventListener('click',async()=>{const b=$('#sdb-run'),s=$('#sdb-status');b.disabled=true;s.textContent='Đang tìm bảng Sổ đầu bài…';try{const tab=await activeTab();const results=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:()=>{const candidates=[window];for(const frame of document.querySelectorAll('iframe')){try{candidates.push(frame.contentWindow)}catch(_){}}let grid=null;for(const win of candidates){try{if(win.jQuery){const g=win.jQuery('#grid').data('kendoGrid');if(g){grid=g;break}}}catch(_){}}if(!grid)return{ok:false,message:'Không tìm thấy bảng #grid/Kendo. Hãy mở trang Sổ đầu bài và hiển thị bảng trước khi chạy.'};const fields=[['XEP_LOAI_HOC_TAP',4],['XEP_LOAI_KY_LUAT',3],['XEP_LOAI_VE_SINH',2],['XEP_LOAI_CHUYEN_CAN',1]];let count=0;grid.dataSource.data().forEach(row=>{if(!String(row.get('TEN_BAI_DAY')||'').trim())return;fields.forEach(([field,value])=>row.set(field,value));row.set('XEP_LOAI_CONG_DIEM',fields.reduce((sum,[field])=>sum+(Number(row.get(field))||0),0));row.set('IS_GV_XAC_NHAN','1');row.set('NHAN_XET_GIAO_VIEN','Học tốt');count++});grid.refresh();return{ok:true,count,message:'Đã cập nhật dữ liệu trên bảng đang tải; chưa lưu lên máy chủ.'}}});const r=results.map(x=>x.result).find(Boolean);if(!r)throw new Error('Không nhận được phản hồi từ trang.');s.textContent=r.ok?`Đã cập nhật ${r.count} hàng.\nHT 4 · KL 3 · VS 2 · CC 1 · Tổng điểm 10 · Hoàn thành · Nhận xét: Học tốt.\n\n${r.message}`:r.message}catch(e){s.textContent='Lỗi: '+(e.message||e)}finally{b.disabled=false}});
async function lbg(action){const s=$('#lbg-status');s.textContent='Đang xử lý…';try{const tab=await activeTab();if(!tab.url.includes('KhaiBaoLichBaoGiang.aspx'))throw new Error('Hãy mở trang Thời khóa biểu → Khai báo lịch báo giảng.');if(action==='clear'&&!confirm('Xóa dữ liệu tuần nguồn đang lưu trên trình duyệt?')){s.textContent='Đã hủy thao tác.';return}const r=await chrome.runtime.sendMessage({action,tabId:tab.id});s.textContent=r?.ok?(r.report||'Đã hoàn tất.'):('LỖI: '+(r?.error||'Không có phản hồi'));}catch(e){s.textContent='LỖI: '+(e.message||e)}}
$('#lbg-capture').addEventListener('click',()=>lbg('capture'));$('#lbg-apply').addEventListener('click',()=>lbg('apply'));$('#lbg-diagnose').addEventListener('click',()=>lbg('diagnose'));$('#lbg-clear').addEventListener('click',()=>lbg('clear'));


// Đọc MIME .eml và chuyển từng ô TKB thành một tiết độc lập.
function qpBytes(input){const clean=input.replace(/=\r?\n/g,'');const out=[];for(let i=0;i<clean.length;i++){if(clean[i]==='='&&/^[0-9a-f]{2}$/i.test(clean.slice(i+1,i+3))){out.push(parseInt(clean.slice(i+1,i+3),16));i+=2;}else{const c=clean.charCodeAt(i);if(c<=255)out.push(c);else out.push(...new TextEncoder().encode(clean[i]));}}return new Uint8Array(out)}
function decodePart(headers,body){const ct=(headers.match(/^content-type:\s*([^\r\n]+)/im)||[])[1]||'text/plain; charset=utf-8';const charset=(ct.match(/charset\s*=\s*"?([^;"\s]+)/i)||[])[1]||'utf-8';const enc=((headers.match(/^content-transfer-encoding:\s*([^\r\n]+)/im)||[])[1]||'').trim().toLowerCase();let bytes;if(enc==='base64'){const bin=atob(body.replace(/[^A-Za-z0-9+/=]/g,''));bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));}else bytes=qpBytes(body);try{return new TextDecoder(charset).decode(bytes)}catch(_){return new TextDecoder('utf-8').decode(bytes)}}
function decodeEml(raw){const src=raw.replace(/\r\n/g,'\n'),cut=src.indexOf('\n\n');if(cut<0)return src;const head=src.slice(0,cut),body=src.slice(cut+2),boundary=(head.match(/^content-type:.*?boundary\s*=\s*"?([^";\n]+)"?/im)||[])[1];if(!boundary)return decodePart(head,body);const parts=body.split('--'+boundary);let plain='',html='';for(const part of parts){const i=part.indexOf('\n\n');if(i<0)continue;const h=part.slice(0,i),b=part.slice(i+2).replace(/\n--?\s*$/,'');if(/^content-type:\s*text\/html/im.test(h))html=decodePart(h,b);else if(/^content-type:\s*text\/plain/im.test(h))plain=decodePart(h,b);}return html||plain||body}
const nrm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').replace(/\s+/g,' ').trim().toLowerCase();
function canonicalSubject(value){
 const raw=String(value||'').replace(/\s+/g,' ').trim();
 const key=nrm(raw).replace(/[.]/g,'').replace(/\s+/g,'');
 const aliases={
  'tanh':'Tiếng Anh','tienganh':'Tiếng Anh','english':'Tiếng Anh',
  'nvan':'Ngữ văn','nguvan':'Ngữ văn',
  'gdtc':'GDTC','giaoducthechat':'GDTC'
 };
 return aliases[key]||raw;
}
function parseEmlSchedule(raw){
 const decoded=decodeEml(raw);
 const doc=new DOMParser().parseFromString(/<html|<table/i.test(decoded)?decoded:`<html><body>${decoded}</body></html>`,'text/html');
 const all=doc.body.textContent||'', flat=nrm(all);
 const dm=flat.match(/(?:co tac dung tu(?: ngay)?|tu ngay)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
 const date=dm?.[1]||'';
 const teacher=(all.match(/Giáo viên\s*:?\s*([^\n\r]+)/i)||all.match(/Giao vien\s*:?\s*([^\n\r]+)/i)||[])[1]?.trim()||'';
 const tables=[...doc.querySelectorAll('table')];let chosen=null,grid=null,headRow=-1;
 for(const table of tables){
  const mat=[];
  [...table.rows].forEach((tr,ri)=>{
   mat[ri]=mat[ri]||[];let ci=0;
   [...tr.cells].forEach(cell=>{
    while(mat[ri][ci]!==undefined)ci++;
    const v=(cell.innerText||cell.textContent||'').replace(/\s+/g,' ').trim();
    const rs=Math.max(1,cell.rowSpan||1),cs=Math.max(1,cell.colSpan||1);
    for(let r=0;r<rs;r++)for(let c=0;c<cs;c++){mat[ri+r]=mat[ri+r]||[];mat[ri+r][ci+c]=v;}
    ci+=cs;
   });
  });
  const hi=mat.findIndex(row=>{
   const vals=(row||[]).map(nrm);
   return vals.some(x=>x==='tiet'||/^tiet\s*\d+$/.test(x))&&vals.some(x=>/^thu\s*2$/.test(x))&&vals.some(x=>/^thu\s*[6-7]$/.test(x));
  });
  if(hi>=0){chosen=table;grid=mat;headRow=hi;break;}
 }
 if(!chosen)return {ok:false,error:`Không tìm thấy bảng TKB có tiêu đề Thứ 2 đến Thứ 6/7. Số bảng HTML: ${tables.length}.`};
 const headers=grid[headRow]||[];
 const dayCols=headers.map((v,i)=>({v:String(v||''),i})).filter(x=>/^thu\s*[2-7]$/.test(nrm(x.v)));
 const pcol=headers.findIndex(x=>nrm(x)==='tiet'),bcol=headers.findIndex(x=>nrm(x)==='buoi');
 if(pcol<0||!dayCols.length)return {ok:false,error:'Không xác định được cột Buổi/Tiết/Thứ.'};
 const entries=[];let session='';
 for(const row of grid.slice(headRow+1)){
  if(!row)continue;
  const rawP=String(row[pcol]||'').trim(),pm=rawP.match(/(?:tiet\s*)?(\d+)/i);
  if(bcol>=0&&row[bcol]){
   const b=String(row[bcol]).trim();
   if(/^(s|sang)$/i.test(b))session='Sáng';
   else if(/^(c|chieu)$/i.test(b))session='Chiều';
   else if(/toi/i.test(b))session='Tối';
  }
  if(!pm)continue;
  const period=Number(pm[1]);
  for(const d of dayCols){
   const cell=String(row[d.i]||'').replace(/\u00a0/g,' ').trim();
   if(!cell||/^[-–—]+$/.test(cell))continue;
   const m=cell.match(/^(\d{1,2}\s*\/\s*\d{1,2})\s*[-–:]\s*(.+?)\s*$/);
   if(!m)continue;
   const subject=canonicalSubject(m[2]);
   if(!subject||/^[-–—]+$/.test(subject))continue;
   entries.push({buoi:session,tiet:period,thu:d.v,lop:m[1].replace(/\s/g,''),monHoc:subject});
  }
 }
 return {ok:true,date,teacher,rows:entries,rawCount:entries.length};
}
let parsedEml=null;
$('#eml-read')?.addEventListener('click',async()=>{const status=$('#eml-status'),file=$('#eml-file')?.files?.[0],btn=$('#eml-read');if(!file){status.textContent='Thầy hãy chọn file email .eml trước.';return}btn.disabled=true;status.textContent='Đang đọc email…';try{const r=parseEmlSchedule(await file.text());if(!r.ok)throw new Error(r.error);parsedEml=r;const lines=r.rows.map((x,i)=>`${i+1}. ${x.thu} – ${x.buoi} – tiết ${x.tiet}: ${x.lop} – ${x.monHoc}`);status.textContent=`Đã đọc: ${file.name}\nNgày áp dụng: ${r.date||'Chưa nhận diện'}\nGiáo viên: ${r.teacher||'Chưa nhận diện'}\nSố tiết tách được: ${r.rows.length}\n\n${lines.join('\n')||'Chưa tách được tiết nào.'}\n\nĐây là bản xem trước, chưa điền vào trang.`;$('#eml-apply').disabled=!r.rows.length;}catch(e){parsedEml=null;$('#eml-apply').disabled=true;status.textContent='Không đọc được email: '+(e.message||e)}finally{btn.disabled=false}});
$('#eml-apply')?.addEventListener('click',async()=>{const status=$('#eml-status'),btn=$('#eml-apply');if(!parsedEml?.rows?.length){status.textContent='Hãy đọc email và xem trước trước.';return}btn.disabled=true;status.textContent='Đang điền thời khóa biểu vào trang…';try{const tab=await activeTab();if(!tab.url.includes('KhaiBaoLichBaoGiang.aspx'))throw new Error('Hãy mở đúng trang Khai báo lịch báo giảng ở tab hiện tại.');const r=await chrome.runtime.sendMessage({action:'importEml',tabId:tab.id,schedule:parsedEml.rows});if(!r?.ok)throw new Error(r?.error||'Không nhận được phản hồi.');status.textContent=r.report;}catch(e){status.textContent='Không điền được: '+(e.message||e)}finally{btn.disabled=false}});
