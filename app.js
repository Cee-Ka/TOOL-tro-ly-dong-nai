(function () {
  'use strict';

  var VERSION = '3.0';
  var HOST_ID = 'tlbg-assistant-host';
  var STORE_KEY = 'tlbg_source_week_v2';
  var MODE_KEY = 'tlbg_lbg_submode_v1';
  var GRID_ID = 'ctl00_ContentPlaceHolder1_ctl00_RadGrid1';

  // Nếu đã mở sẵn trên trang thì chỉ bật/hiện lại bảng
  if (window.__TLBG_STATE__ && document.getElementById(HOST_ID)) {
    window.__TLBG_TOGGLE__(true);
    return;
  }

  // ---------- Tìm window chứa Kendo Grid hoặc Telerik RadGrid ----------
  function getAccessibleWindows() {
    var list = [window];
    var frames = document.querySelectorAll('iframe, frame');
    for (var i = 0; i < frames.length; i++) {
      try {
        if (frames[i].contentWindow && frames[i].contentWindow.document) {
          list.push(frames[i].contentWindow);
        }
      } catch (_) {}
    }
    return list;
  }

  function findSdbGrid() {
    var wins = getAccessibleWindows();
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i];
      try {
        if (win.jQuery) {
          var g = win.jQuery('#grid').data('kendoGrid');
          if (g) return { win: win, grid: g };
        }
      } catch (_) {}
    }
    return null;
  }

  function findLbgGrid() {
    var wins = getAccessibleWindows();
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i];
      try {
        var grid = win.document.getElementById(GRID_ID);
        if (grid) return { win: win, grid: grid };
      } catch (_) {}
    }
    return null;
  }

  function isSchoolHost() {
    return location.hostname === 'truong.dongnai.edu.vn';
  }

  function detectContext() {
    if (!isSchoolHost()) {
      return { page: 'other', label: 'Chưa mở trang trường truong.dongnai.edu.vn' };
    }
    if (findSdbGrid()) {
      return { page: 'sdb', label: 'Đã nhận diện: Sổ đầu bài' };
    }
    if (findLbgGrid() || location.href.indexOf('KhaiBaoLichBaoGiang.aspx') !== -1) {
      return { page: 'lbg', label: 'Đã nhận diện: Lịch báo giảng' };
    }
    return { page: 'portal', label: 'Đang ở trang trường · Hãy mở Sổ đầu bài hoặc Lịch báo giảng' };
  }

  // ---------- Nghiệp vụ Sổ đầu bài ----------
  function runSdbFill() {
    var found = findSdbGrid();
    if (!found) {
      return {
        ok: false,
        message: 'Không tìm thấy bảng Sổ đầu bài trên trang này. Thầy/Cô hãy mở đúng mục Sổ đầu bài và cho hiển thị bảng trước khi bấm nhé.'
      };
    }
    var grid = found.grid;
    var fields = [
      ['XEP_LOAI_HOC_TAP', 4],
      ['XEP_LOAI_KY_LUAT', 3],
      ['XEP_LOAI_VE_SINH', 2],
      ['XEP_LOAI_CHUYEN_CAN', 1]
    ];
    var count = 0;
    grid.dataSource.data().forEach(function (row) {
      if (!String(row.get('TEN_BAI_DAY') || '').trim()) return;
      fields.forEach(function (pair) {
        row.set(pair[0], pair[1]);
      });
      row.set(
        'XEP_LOAI_CONG_DIEM',
        fields.reduce(function (sum, pair) {
          return sum + (Number(row.get(pair[0])) || 0);
        }, 0)
      );
      row.set('IS_GV_XAC_NHAN', '1');
      row.set('NHAN_XET_GIAO_VIEN', 'Học tốt');
      count++;
    });
    grid.refresh();
    return {
      ok: true,
      count: count,
      message:
        count > 0
          ? 'Đã điền xong ' + count + ' dòng có tên bài dạy (HT 4 · KL 3 · VS 2 · CC 1 · Tổng 10 · Hoàn thành · Học tốt).'
          : 'Không có dòng nào có Tên bài dạy để điền.'
    };
  }

  // ---------- Nghiệp vụ Lịch báo giảng (Lấy tuần mẫu / Điền tuần mới / Kiểm tra) ----------
  function runLbgWork(action, sourcePack) {
    var found = findLbgGrid();
    if (!found) {
      return {
        ok: false,
        error: 'Không tìm thấy bảng Lịch báo giảng. Thầy/Cô hãy mở mục Thời khóa biểu → Khai báo lịch báo giảng.'
      };
    }
    var win = found.win;
    var grid = found.grid;

    var rows = Array.prototype.slice.call(grid.querySelectorAll('tr')).filter(function (tr) {
      return (
        tr.querySelector('input[id*="_rcbCongViecThucHien_Input"]') &&
        tr.querySelectorAll('input[id],textarea[id],select[id]').length > 5
      );
    });

    function findInput(tr, suffix) {
      var list = tr.querySelectorAll('input,textarea,select');
      for (var i = 0; i < list.length; i++) {
        if (list[i].id && list[i].id.indexOf(suffix) !== -1) return list[i];
      }
      return null;
    }

    function combo(input) {
      try {
        return input && typeof win.$find === 'function'
          ? win.$find(input.id.replace(/_Input$/, ''))
          : null;
      } catch (_) {
        return null;
      }
    }

    function getText(tr, suffix) {
      var el = findInput(tr, suffix + '_Input');
      var c = combo(el);
      return String((c && c.get_text ? c.get_text() : null) ?? (el ? el.value : '') ?? '').trim();
    }

    var headers = Array.prototype.slice.call(grid.querySelectorAll('tr')).filter(function (tr) {
      var txt = tr.innerText || '';
      return /Bài dạy/i.test(txt) && /Kiểu giảng dạy/i.test(txt);
    });

    var lessonIndex = -1;
    if (headers.length) {
      var cells = Array.prototype.slice.call(headers[0].children).filter(function (el) {
        return el.tagName === 'TH' || el.tagName === 'TD';
      });
      for (var h = 0; h < cells.length; h++) {
        if (/Bài dạy/i.test(cells[h].innerText || '')) {
          lessonIndex = h;
          break;
        }
      }
    }

    function directCells(tr) {
      return Array.prototype.slice.call(tr.children).filter(function (el) {
        return el.tagName === 'TD' || el.tagName === 'TH';
      });
    }

    function lessonCell(tr) {
      return lessonIndex >= 0 ? directCells(tr)[lessonIndex] || null : null;
    }

    function lessonValue(tr) {
      var cell = lessonCell(tr);
      if (!cell) return '';
      var el = cell.querySelector('textarea,input:not([type=hidden]),select,[contenteditable="true"]');
      if (el) return String(el.value ?? el.innerText ?? '').trim();
      var ci = cell.querySelector('input[id$="_Input"]');
      var c = combo(ci);
      if (c && c.get_text) return String(c.get_text()).trim();
      return (cell.innerText || '').replace(/\s+/g, ' ').trim();
    }

    function snapshot(tr, index) {
      var ppctEl = findInput(tr, '_txtTietTheoPPCT');
      return {
        index: index,
        type: getText(tr, '_rcbCongViecThucHien'),
        subject: getText(tr, '_rcbMonHoc'),
        classText: getText(tr, '_rcbLopHocs') || getText(tr, '_rcbLopHoc'),
        lesson: lessonValue(tr),
        ppct: ppctEl ? ppctEl.value || '' : ''
      };
    }

    if (action === 'diagnose') {
      var sample = rows.slice(0, 6).map(function (tr, i) {
        return {
          row: i + 1,
          ids: Array.prototype.slice
            .call(tr.querySelectorAll('input,textarea,select'))
            .map(function (e) { return e.id; })
            .filter(Boolean),
          cells: directCells(tr).map(function (c, j) {
            return j + ':' + (c.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80);
          })
        };
      });
      return {
        ok: true,
        report:
          'Số bản ghi thực tế: ' + rows.length +
          '\nCột Bài dạy nhận diện: ' + (lessonIndex >= 0 ? lessonIndex : 'CHƯA NHẬN DIỆN') +
          '\n\nMẫu 6 dòng đầu:\n' + JSON.stringify(sample, null, 2).slice(0, 6000)
      };
    }

    if (!rows.length) {
      return { ok: false, error: 'Không tìm thấy dòng dữ liệu nào trong bảng.' };
    }

    if (action === 'capture') {
      var data = rows.map(snapshot);
      var usable = data.filter(function (r) {
        return r.subject || r.classText || r.lesson;
      });
      return {
        ok: true,
        pack: {
          savedAt: new Date().toISOString(),
          url: win.location.href,
          rowCount: rows.length,
          usableCount: usable.length,
          lessonIndex: lessonIndex,
          rows: data
        },
        usableCount: usable.length,
        rowCount: rows.length,
        lessonFound: lessonIndex >= 0
      };
    }

    if (action === 'apply') {
      if (!sourcePack || !sourcePack.rows) {
        return { ok: false, error: 'Dữ liệu tuần mẫu không hợp lệ.' };
      }
      if (rows.length !== sourcePack.rows.length) {
        return {
          ok: false,
          error:
            'DỪNG AN TOÀN: Tuần mẫu có ' + sourcePack.rows.length +
            ' dòng nhưng tuần hiện tại có ' + rows.length +
            ' dòng nên công cụ không điền để tránh lệch dòng.'
        };
      }

      function setCombo(tr, suffix, wanted) {
        if (!wanted) return { ok: true, skip: true };
        var input = findInput(tr, suffix + '_Input');
        if (!input) return { ok: false, reason: 'Không tìm thấy ô ' + suffix };
        var c = combo(input);
        if (!c) return { ok: false, reason: 'Không truy cập được danh sách ' + suffix };
        try {
          var item = c.findItemByText ? c.findItemByText(wanted) : null;
          if (item && item.select) {
            item.select();
            if (c.commitChanges) c.commitChanges();
            return { ok: true };
          }
          if (c.set_text) {
            c.set_text(wanted);
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return { ok: true, warning: 'Đã đặt chữ, cần kiểm tra lại' };
          }
        } catch (e) {
          return { ok: false, reason: String((e && e.message) || e) };
        }
        return { ok: false, reason: 'Không chọn được mục tương ứng' };
      }

      function setClass(tr, wanted) {
        if (!wanted) return { ok: true, skip: true };
        var input = findInput(tr, '_rcbLopHocs_Input');
        var c = combo(input);
        if (c && c.get_items) {
          var wantedList = wanted.split(/[,;\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
          var items = c.get_items();
          var foundNames = [];
          for (var i = 0; i < items.get_count(); i++) {
            var it = items.getItem(i);
            var txt = it.get_text().trim();
            var yes = wantedList.indexOf(txt) !== -1;
            if (yes) foundNames.push(txt);
            if (it.set_checked) it.set_checked(yes);
          }
          if (foundNames.length) {
            if (c.repaint) c.repaint();
            if (c.commitChanges) c.commitChanges();
            return { ok: true };
          }
        }
        var single = setCombo(tr, '_rcbLopHoc', wanted);
        return single.ok ? single : { ok: false, reason: 'Không tìm thấy lớp trong danh sách' };
      }

      function setLesson(tr, value) {
        if (!value || lessonIndex < 0) {
          return { ok: !value, reason: value ? 'Chưa nhận diện được cột Bài dạy' : '' };
        }
        var cell = lessonCell(tr);
        if (!cell) return { ok: false, reason: 'Không tìm thấy ô Bài dạy' };
        var el = cell.querySelector('textarea,input:not([type=hidden]),select,[contenteditable="true"]');
        if (!el) {
          var ci = cell.querySelector('input[id$="_Input"]');
          var c = combo(ci);
          var it = c && c.findItemByText ? c.findItemByText(value) : null;
          if (it && it.select) {
            it.select();
            return { ok: true };
          }
          return { ok: false, reason: 'Ô Bài dạy không cho chỉnh sửa trực tiếp' };
        }
        if (el.tagName === 'SELECT') {
          var opt = Array.prototype.slice.call(el.options).find(function (o) {
            return o.text.trim() === value || o.value === value;
          });
          if (!opt) return { ok: false, reason: 'Không có lựa chọn Bài dạy tương ứng' };
          el.value = opt.value;
        } else if (el.isContentEditable) {
          el.innerText = value;
        } else {
          el.value = value;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true };
      }

      var details = [];
      var okCount = 0;
      var warnCount = 0;
      rows.forEach(function (tr, i) {
        var s = sourcePack.rows[i];
        if (!s || !(s.subject || s.classText || s.lesson)) return;
        var results = [['Kiểu giảng dạy', setCombo(tr, '_rcbCongViecThucHien', 'Lên lớp')]];
        if (s.subject) results.push(['Môn học', setCombo(tr, '_rcbMonHoc', s.subject)]);
        if (s.classText) results.push(['Lớp học', setClass(tr, s.classText)]);
        if (s.lesson) results.push(['Bài dạy', setLesson(tr, s.lesson)]);
        results.push(['GV xác nhận', setCombo(tr, '_rcbTrangThaiGV', 'Hoàn thành')]);
        var bad = results.filter(function (x) { return !x[1].ok; });
        if (bad.length) {
          warnCount++;
          details.push('Dòng ' + (i + 1) + ': Cần kiểm tra — ' + bad.map(function (x) { return x[0] + ': ' + x[1].reason; }).join('; '));
        } else {
          okCount++;
          details.push('Dòng ' + (i + 1) + ': Đã điền (' + [s.classText, s.subject].filter(Boolean).join(' · ') + ')');
        }
      });

      return {
        ok: true,
        total: okCount + warnCount,
        okCount: okCount,
        warnCount: warnCount,
        details: details
      };
    }

    return { ok: false, error: 'Thao tác không hợp lệ.' };
  }

  // ---------- Đọc file MIME .eml & điền TKB ----------
  function qpBytes(input) {
    var clean = input.replace(/=\r?\n/g, '');
    var out = [];
    for (var i = 0; i < clean.length; i++) {
      if (clean[i] === '=' && /^[0-9a-f]{2}$/i.test(clean.slice(i + 1, i + 3))) {
        out.push(parseInt(clean.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        var c = clean.charCodeAt(i);
        if (c <= 255) {
          out.push(c);
        } else {
          var encoded = new TextEncoder().encode(clean[i]);
          for (var j = 0; j < encoded.length; j++) out.push(encoded[j]);
        }
      }
    }
    return new Uint8Array(out);
  }

  function decodePart(headers, body) {
    var ct = (headers.match(/^content-type:\s*([^\r\n]+)/im) || [])[1] || 'text/plain; charset=utf-8';
    var charset = (ct.match(/charset\s*=\s*"?([^;"\s]+)/i) || [])[1] || 'utf-8';
    var enc = ((headers.match(/^content-transfer-encoding:\s*([^\r\n]+)/im) || [])[1] || '').trim().toLowerCase();
    var bytes;
    if (enc === 'base64') {
      var bin = atob(body.replace(/[^A-Za-z0-9+/=]/g, ''));
      bytes = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); });
    } else {
      bytes = qpBytes(body);
    }
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch (_) {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }

  function decodeEml(raw) {
    var src = raw.replace(/\r\n/g, '\n');
    var cut = src.indexOf('\n\n');
    if (cut < 0) return src;
    var head = src.slice(0, cut);
    var body = src.slice(cut + 2);
    var boundary = (head.match(/^content-type:.*?boundary\s*=\s*"?([^";\n]+)"?/im) || [])[1];
    if (!boundary) return decodePart(head, body);
    var parts = body.split('--' + boundary);
    var plain = '';
    var html = '';
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      var idx = part.indexOf('\n\n');
      if (idx < 0) continue;
      var h = part.slice(0, idx);
      var b = part.slice(idx + 2).replace(/\n--?\s*$/, '');
      if (/^content-type:\s*text\/html/im.test(h)) html = decodePart(h, b);
      else if (/^content-type:\s*text\/plain/im.test(h)) plain = decodePart(h, b);
    }
    return html || plain || body;
  }

  function nrm(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function canonicalSubject(value) {
    var raw = String(value || '').replace(/\s+/g, ' ').trim();
    var key = nrm(raw).replace(/[.]/g, '').replace(/\s+/g, '');
    var aliases = {
      tanh: 'Tiếng Anh',
      tienganh: 'Tiếng Anh',
      english: 'Tiếng Anh',
      nvan: 'Ngữ văn',
      nguvan: 'Ngữ văn',
      gdtc: 'GDTC',
      giaoducthechat: 'GDTC'
    };
    return aliases[key] || raw;
  }

  function parseEmlSchedule(raw) {
    var decoded = decodeEml(raw);
    var doc = new DOMParser().parseFromString(
      /<html|<table/i.test(decoded) ? decoded : '<html><body>' + decoded + '</body></html>',
      'text/html'
    );
    var all = doc.body.textContent || '';
    var flat = nrm(all);
    var dm = flat.match(/(?:co tac dung tu(?: ngay)?|tu ngay)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
    var date = dm ? dm[1] : '';
    var teacherMatch = all.match(/Giáo viên\s*:?\s*([^\n\r]+)/i) || all.match(/Giao vien\s*:?\s*([^\n\r]+)/i);
    var teacher = teacherMatch && teacherMatch[1] ? teacherMatch[1].trim() : '';
    var tables = Array.prototype.slice.call(doc.querySelectorAll('table'));
    var chosen = null;
    var grid = null;
    var headRow = -1;

    for (var t = 0; t < tables.length; t++) {
      var table = tables[t];
      var mat = [];
      Array.prototype.slice.call(table.rows).forEach(function (tr, ri) {
        mat[ri] = mat[ri] || [];
        var ci = 0;
        Array.prototype.slice.call(tr.cells).forEach(function (cell) {
          while (mat[ri][ci] !== undefined) ci++;
          var v = (cell.innerText || cell.textContent || '').replace(/\s+/g, ' ').trim();
          var rs = Math.max(1, cell.rowSpan || 1);
          var cs = Math.max(1, cell.colSpan || 1);
          for (var r = 0; r < rs; r++) {
            for (var c = 0; c < cs; c++) {
              mat[ri + r] = mat[ri + r] || [];
              mat[ri + r][ci + c] = v;
            }
          }
          ci += cs;
        });
      });

      var hi = mat.findIndex(function (row) {
        var vals = (row || []).map(nrm);
        return (
          vals.some(function (x) { return x === 'tiet' || /^tiet\s*\d+$/.test(x); }) &&
          vals.some(function (x) { return /^thu\s*2$/.test(x); }) &&
          vals.some(function (x) { return /^thu\s*[6-7]$/.test(x); })
        );
      });

      if (hi >= 0) {
        chosen = table;
        grid = mat;
        headRow = hi;
        break;
      }
    }

    if (!chosen) {
      return {
        ok: false,
        error: 'Không tìm thấy bảng Thời khóa biểu có tiêu đề Thứ 2 đến Thứ 6/7 trong email này.'
      };
    }

    var headers = grid[headRow] || [];
    var dayCols = headers
      .map(function (v, i) { return { v: String(v || ''), i: i }; })
      .filter(function (x) { return /^thu\s*[2-7]$/.test(nrm(x.v)); });
    var pcol = headers.findIndex(function (x) { return nrm(x) === 'tiet'; });
    var bcol = headers.findIndex(function (x) { return nrm(x) === 'buoi'; });

    if (pcol < 0 || !dayCols.length) {
      return { ok: false, error: 'Không xác định được cột Buổi / Tiết / Thứ trong email.' };
    }

    var entries = [];
    var session = '';
    grid.slice(headRow + 1).forEach(function (row) {
      if (!row) return;
      var rawP = String(row[pcol] || '').trim();
      var pm = rawP.match(/(?:tiet\s*)?(\d+)/i);
      if (bcol >= 0 && row[bcol]) {
        var b = String(row[bcol]).trim();
        if (/^(s|sang)$/i.test(nrm(b))) session = 'Sáng';
        else if (/^(c|chieu)$/i.test(nrm(b))) session = 'Chiều';
        else if (/toi/i.test(nrm(b))) session = 'Tối';
      }
      if (!pm) return;
      var period = Number(pm[1]);
      dayCols.forEach(function (d) {
        var cell = String(row[d.i] || '').replace(/\u00a0/g, ' ').trim();
        if (!cell || /^[-–—]+$/.test(cell)) return;
        var m = cell.match(/^(\d{1,2}\s*\/\s*\d{1,2})\s*[-–:]\s*(.+?)\s*$/);
        if (!m) return;
        var subject = canonicalSubject(m[2]);
        if (!subject || /^[-–—]+$/.test(subject)) return;
        entries.push({
          buoi: session,
          tiet: period,
          thu: d.v,
          lop: m[1].replace(/\s/g, ''),
          monHoc: subject
        });
      });
    });

    return { ok: true, date: date, teacher: teacher, rows: entries };
  }

  function importEmailSchedule(schedule) {
    var found = findLbgGrid();
    if (!found) {
      return {
        ok: false,
        error: 'Không tìm thấy bảng Lịch báo giảng. Thầy/Cô hãy mở đúng trang Khai báo lịch báo giảng.'
      };
    }
    var win = found.win;
    var doc = win.document;

    function norm(s) {
      return (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function findControl(row, suffix) {
      var el = row.querySelector('[id$="_' + suffix + '"]');
      return el && typeof win.$find === 'function' ? win.$find(el.id) : null;
    }

    function setSingle(cb, label) {
      if (!cb) return 'KHÔNG TÌM THẤY ĐIỀU KHIỂN';
      var sel = cb.get_selectedItem ? cb.get_selectedItem() : null;
      var current = norm(sel && sel.get_text ? sel.get_text() : '');
      if (current === label) return 'Đã đúng';
      if (current) return 'XUNG ĐỘT: đang là ' + current;
      var items = cb.get_items ? cb.get_items() : null;
      var count = items && items.get_count ? items.get_count() : 0;
      var item = null;
      for (var i = 0; i < count; i++) {
        var x = items.getItem(i);
        if (norm(x.get_text ? x.get_text() : '') === label) {
          item = x;
          break;
        }
      }
      if (!item) return 'KHÔNG CÓ MỤC: ' + label;
      if (cb.trackChanges) cb.trackChanges();
      item.select();
      if (cb.commitChanges) cb.commitChanges();
      return 'Đã điền';
    }

    function setClass(cb, label) {
      if (!cb) return 'KHÔNG TÌM THẤY ĐIỀU KHIỂN';
      var checked = cb.get_checkedItems ? cb.get_checkedItems() : [];
      var names = Array.prototype.slice.call(checked).map(function (x) {
        return norm(x.get_text ? x.get_text() : '');
      });
      if (names.indexOf(label) !== -1) return 'Đã đúng';
      if (names.length) return 'XUNG ĐỘT: đang chọn ' + names.join(', ');
      var items = cb.get_items ? cb.get_items() : null;
      var count = items && items.get_count ? items.get_count() : 0;
      var item = null;
      for (var i = 0; i < count; i++) {
        var x = items.getItem(i);
        if (norm(x.get_text ? x.get_text() : '') === label) {
          item = x;
          break;
        }
      }
      if (!item) return 'KHÔNG CÓ LỚP: ' + label;
      if (cb.trackChanges) cb.trackChanges();
      item.set_checked(true);
      if (cb.commitChanges) cb.commitChanges();
      return 'Đã điền';
    }

    var output = [];
    var failed = 0;
    for (var idx = 0; idx < schedule.length; idx++) {
      var e = schedule[idx];
      var dayMatch = String(e.thu || '').match(/[2-7]/);
      var day = dayMatch ? Number(dayMatch[0]) : 0;
      var period = Number(e.tiet);
      var sessionFlat = norm(e.buoi).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!day || period < 1 || period > 5 || !(sessionFlat.indexOf('sang') === 0 || sessionFlat.indexOf('chieu') === 0)) {
        output.push({ dong: '—', buoi: e.buoi, tiet: period, lop: e.lop, mon: e.monHoc, issue: 'Dữ liệu Thứ/Buổi/Tiết không hợp lệ' });
        failed++;
        continue;
      }
      var isAfternoon = sessionFlat.indexOf('chieu') === 0;
      var rowIndex = (day - 2) * 10 + (isAfternoon ? 5 : 0) + period - 1;
      var row = doc.getElementById(GRID_ID + '_ctl00__' + rowIndex);
      if (!row) {
        output.push({ dong: rowIndex + 1, buoi: e.buoi, tiet: period, lop: e.lop, mon: e.monHoc, issue: 'Không tìm thấy dòng trên bảng' });
        failed++;
        continue;
      }
      var mode = setSingle(findControl(row, 'rcbCongViecThucHien'), 'Lên lớp');
      var subject = setSingle(findControl(row, 'rcbMonHoc'), e.monHoc);
      var cls = setClass(findControl(row, 'rcbLopHocs'), e.lop);
      var hasIssue = [mode, subject, cls].some(function (x) { return /XUNG ĐỘT|KHÔNG/.test(x); });
      if (hasIssue) failed++;
      output.push({
        dong: rowIndex + 1,
        buoi: e.buoi,
        tiet: period,
        lop: e.lop,
        mon: e.monHoc,
        congviec: mode,
        mon_kq: subject,
        lop_kq: cls,
        hasIssue: hasIssue
      });
    }

    return {
      ok: true,
      total: schedule.length,
      successCount: schedule.length - failed,
      failedCount: failed,
      details: output
    };
  }

  // ---------- Lưu trữ cục bộ tuần mẫu ----------
  function readSavedWeek() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeSavedWeek(pack) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(pack));
    } catch (_) {}
  }

  function clearSavedWeek() {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch (_) {}
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + d.toLocaleDateString('vi-VN');
    } catch (_) {
      return '';
    }
  }

  // ---------- Tạo giao diện Flat Design trong Shadow DOM ----------
  var host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;';
  document.body.appendChild(host);

  var shadow = host.attachShadow({ mode: 'open' });

  var css = [
    ':host { all: initial; font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; color: #0f172a; }',
    '*, *::before, *::after { box-sizing: border-box; }',
    '.panel { width: min(410px, calc(100vw - 24px)); max-height: calc(100vh - 32px); background: #ffffff; border: 2px solid #0f766e; border-radius: 8px; display: flex; flex-direction: column; overflow: hidden; }',
    '.panel.minimized { width: auto; }',
    '.panel.minimized .body, .panel.minimized .context-bar, .panel.minimized .tabs, .panel.minimized .footer { display: none; }',
    '.header { background: #0f766e; color: #ffffff; padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; cursor: grab; user-select: none; }',
    '.header:active { cursor: grabbing; }',
    '.brand { display: flex; align-items: center; gap: 9px; min-width: 0; }',
    '.brand-title { font-size: 15px; font-weight: 800; letter-spacing: -0.01em; white-space: nowrap; }',
    '.ver { font-size: 11px; font-weight: 700; background: #115e59; color: #ccfbf1; padding: 2px 7px; border-radius: 999px; }',
    '.hdr-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }',
    '.icon-btn { background: #115e59; color: #ffffff; border: 1.5px solid #2dd4bf; border-radius: 6px; padding: 5px 8px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; line-height: 1; }',
    '.icon-btn:hover { background: #0d4a46; }',
    '.icon-btn:focus-visible, button:focus-visible, input:focus-visible { outline: 3px solid #c2410c; outline-offset: 2px; }',
    '.context-bar { background: #f4f7f6; border-bottom: 1.5px solid #cbd5e1; padding: 8px 14px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 600; color: #115e59; }',
    '.context-pill { display: inline-flex; align-items: center; gap: 6px; }',
    '.dot { width: 8px; height: 8px; border-radius: 999px; background: #15803d; flex-shrink: 0; }',
    '.dot.warn { background: #c2410c; }',
    '.link-btn { background: transparent; border: 0; color: #0f766e; font-size: 12px; font-weight: 700; cursor: pointer; text-decoration: underline; padding: 2px 4px; }',
    '.tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px 14px; background: #ffffff; border-bottom: 1.5px solid #cbd5e1; }',
    '.tab { border: 2px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 6px; padding: 9px 10px; font-size: 13.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 7px; }',
    '.tab:hover { background: #e6efef; }',
    '.tab.active { background: #ccfbf1; border-color: #0f766e; color: #115e59; }',
    '.body { padding: 14px; overflow-y: auto; display: grid; gap: 12px; background: #f4f7f6; }',
    '.card { background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 14px; display: grid; gap: 10px; }',
    '.card h3 { margin: 0; font-size: 15px; font-weight: 800; color: #0f172a; }',
    '.desc { margin: 0; font-size: 13px; line-height: 1.5; color: #475569; }',
    '.rule-chips { display: flex; flex-wrap: wrap; gap: 6px; }',
    '.chip { font-size: 12px; font-weight: 700; background: #e6efef; color: #0f172a; padding: 4px 8px; border-radius: 4px; border: 1px solid #cbd5e1; }',
    '.btn { width: 100%; border: 2px solid transparent; border-radius: 6px; padding: 11px 14px; font-size: 14px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: background-color 150ms ease; }',
    '.btn:disabled { opacity: 0.5; cursor: not-allowed; }',
    '.btn-primary { background: #0f766e; color: #ffffff; border-color: #115e59; }',
    '.btn-primary:hover:not(:disabled) { background: #115e59; }',
    '.btn-accent { background: #c2410c; color: #ffffff; border-color: #9a3412; }',
    '.btn-accent:hover:not(:disabled) { background: #9a3412; }',
    '.btn-secondary { background: #ffffff; color: #0f172a; border-color: #94a3b8; }',
    '.btn-secondary:hover:not(:disabled) { background: #e6efef; }',
    '.btn-danger-outline { background: #ffffff; color: #b91c1c; border-color: #fca5a5; padding: 7px 10px; font-size: 12.5px; }',
    '.btn-danger-outline:hover:not(:disabled) { background: #fee2e2; }',
    '.sub-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; background: #e6efef; padding: 4px; border-radius: 6px; border: 1.5px solid #cbd5e1; }',
    '.sub-tab { border: 0; background: transparent; color: #334155; font-size: 13px; font-weight: 700; padding: 8px 6px; border-radius: 4px; cursor: pointer; }',
    '.sub-tab.active { background: #ffffff; color: #0f766e; border: 1.5px solid #0f766e; }',
    '.step-row { display: flex; align-items: flex-start; gap: 10px; }',
    '.step-badge { width: 24px; height: 24px; border-radius: 999px; background: #0f766e; color: #ffffff; font-size: 12.5px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; }',
    '.saved-box { background: #e0f2fe; border: 1.5px solid #7dd3fc; color: #0c4a6e; border-radius: 6px; padding: 10px 12px; font-size: 12.5px; display: grid; gap: 8px; }',
    '.saved-box.empty { background: #f8fafc; border-color: #cbd5e1; color: #475569; }',
    '.confirm-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: #fee2e2; border: 1.5px solid #fca5a5; color: #7f1d1d; padding: 8px 10px; border-radius: 6px; font-size: 12.5px; font-weight: 700; }',
    '.confirm-btns { display: flex; gap: 6px; }',
    '.mini-btn { border: 1.5px solid #94a3b8; background: #ffffff; color: #0f172a; border-radius: 4px; padding: 4px 9px; font-size: 12px; font-weight: 700; cursor: pointer; }',
    '.mini-btn.danger { background: #b91c1c; border-color: #991b1b; color: #ffffff; }',
    '.dropzone { border: 2px dashed #0f766e; background: #f0fdfa; border-radius: 6px; padding: 16px 12px; text-align: center; cursor: pointer; display: grid; gap: 6px; justify-items: center; }',
    '.dropzone.dragover { background: #ccfbf1; border-color: #c2410c; }',
    '.dropzone-title { font-size: 13.5px; font-weight: 800; color: #115e59; }',
    '.dropzone-sub { font-size: 12px; color: #475569; }',
    '.preview-box { background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 10px; display: grid; gap: 8px; }',
    '.preview-meta { font-size: 12.5px; color: #0f172a; line-height: 1.45; }',
    '.preview-list { max-height: 150px; overflow-y: auto; border-top: 1px solid #cbd5e1; padding-top: 6px; display: grid; gap: 4px; font-size: 12px; }',
    '.preview-item { display: flex; justify-content: space-between; gap: 8px; padding: 4px 6px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 4px; }',
    '.status-box { border-radius: 6px; padding: 10px 12px; font-size: 13px; line-height: 1.45; border: 1.5px solid #cbd5e1; background: #f8fafc; color: #0f172a; }',
    '.status-box.ok { background: #dcfce7; border-color: #86efac; color: #14532d; }',
    '.status-box.err { background: #fee2e2; border-color: #fca5a5; color: #7f1d1d; }',
    '.status-box.warn { background: #ffedd5; border-color: #fdba74; color: #7c2d12; }',
    '.stats-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }',
    '.stat { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 8px; font-size: 12.5px; font-weight: 700; text-align: center; }',
    '.details-toggle { margin-top: 8px; font-size: 12px; }',
    '.details-toggle summary { cursor: pointer; font-weight: 700; color: #0f766e; }',
    '.details-list { max-height: 140px; overflow-y: auto; margin-top: 6px; font-size: 12px; white-space: pre-wrap; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 4px; padding: 8px; color: #334155; }',
    '.safety-banner { background: #ffedd5; border: 1.5px solid #fdba74; color: #9a3412; border-radius: 6px; padding: 9px 11px; font-size: 12px; font-weight: 700; line-height: 1.45; }',
    '.footer { background: #ffffff; border-top: 1.5px solid #cbd5e1; padding: 9px 14px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; color: #475569; flex-wrap: wrap; }',
    '.hidden { display: none !important; }',
    '@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }'
  ].join('\n');

  shadow.innerHTML = [
    '<style>' + css + '</style>',
    '<section class="panel" id="tlbg-panel" role="dialog" aria-label="Trợ lý Đồng Nai">',
    '  <header class="header" id="tlbg-drag-handle">',
    '    <div class="brand">',
    '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M9 10l2 2 4-4"/></svg>',
    '      <span class="brand-title">Trợ lý Đồng Nai</span>',
    '      <span class="ver">v' + VERSION + '</span>',
    '    </div>',
    '    <div class="hdr-actions">',
    '      <button type="button" class="icon-btn" id="btn-dock" title="Chuyển sang bên trái hoặc phải">Đổi bên</button>',
    '      <button type="button" class="icon-btn" id="btn-min" title="Thu gọn hoặc mở rộng">Thu gọn</button>',
    '      <button type="button" class="icon-btn" id="btn-close" aria-label="Đóng bảng">✕</button>',
    '    </div>',
    '  </header>',
    '  <div class="context-bar">',
    '    <span class="context-pill"><span class="dot" id="ctx-dot"></span><span id="ctx-label">Đang kiểm tra trang…</span></span>',
    '    <button type="button" class="link-btn" id="btn-redetect">Nhận diện lại</button>',
    '  </div>',
    '  <nav class="tabs" id="main-tabs" role="tablist">',
    '    <button type="button" class="tab active" data-tab="sdb" role="tab" aria-selected="true">Sổ đầu bài</button>',
    '    <button type="button" class="tab" data-tab="lbg" role="tab" aria-selected="false">Lịch báo giảng</button>',
    '  </nav>',
    '  <div class="body">',
    '    <div class="card hidden" id="view-other">',
    '      <h3>Chưa mở trang trường Đồng Nai</h3>',
    '      <p class="desc">Công cụ này chỉ hoạt động trên trang <strong>truong.dongnai.edu.vn</strong>. Thầy/Cô hãy mở trang trường, đăng nhập rồi bấm lại nút Trợ lý Đồng Nai nhé.</p>',
    '      <button type="button" class="btn btn-primary" id="btn-open-school">Mở trang truong.dongnai.edu.vn</button>',
    '    </div>',
    '    <div id="view-sdb" class="card">',
    '      <h3>Điền nhanh Sổ đầu bài</h3>',
    '      <p class="desc">Tự động điền điểm &amp; nhận xét cho mọi dòng đã có <strong>Tên bài dạy</strong> trên bảng đang mở:</p>',
    '      <div class="rule-chips">',
    '        <span class="chip">HT = 4</span><span class="chip">KL = 3</span><span class="chip">VS = 2</span><span class="chip">CC = 1</span><span class="chip">Tổng = 10</span><span class="chip">Hoàn thành · Học tốt</span>',
    '      </div>',
    '      <button type="button" class="btn btn-primary" id="sdb-run">Điền tự động Sổ đầu bài</button>',
    '      <div class="status-box" id="sdb-status" role="status">Mở bảng Sổ đầu bài trên trang trường rồi bấm nút phía trên.</div>',
    '      <div class="safety-banner">Lưu ý: Công cụ không tự bấm Lưu. Thầy/Cô kiểm tra lại rồi tự bấm nút Lưu của trang trường.</div>',
    '    </div>',
    '    <div id="view-lbg" class="hidden" style="display:grid;gap:12px;">',
    '      <div class="sub-switch" role="tablist">',
    '        <button type="button" class="sub-tab active" data-sub="copy">Chép tuần mẫu</button>',
    '        <button type="button" class="sub-tab" data-sub="eml">Từ Email (.eml)</button>',
    '      </div>',
    '      <div id="sub-copy" class="card">',
    '        <h3>Sao chép Lịch báo giảng sang tuần mới</h3>',
    '        <div class="saved-box empty" id="saved-week-box"></div>',
    '        <div class="confirm-bar hidden" id="clear-confirm">',
    '          <span>Xóa dữ liệu tuần mẫu đã lưu?</span>',
    '          <div class="confirm-btns">',
    '            <button type="button" class="mini-btn danger" id="clear-yes">Xóa</button>',
    '            <button type="button" class="mini-btn" id="clear-no">Giữ lại</button>',
    '          </div>',
    '        </div>',
    '        <div class="step-row">',
    '          <span class="step-badge">1</span>',
    '          <div style="flex:1;display:grid;gap:6px;">',
    '            <p class="desc">Mở tuần đã làm sẵn trên trang trường rồi bấm:</p>',
    '            <button type="button" class="btn btn-secondary" id="lbg-capture">Lấy dữ liệu tuần này</button>',
    '          </div>',
    '        </div>',
    '        <div class="step-row">',
    '          <span class="step-badge">2</span>',
    '          <div style="flex:1;display:grid;gap:6px;">',
    '            <p class="desc">Chuyển sang tuần mới cần điền rồi bấm:</p>',
    '            <button type="button" class="btn btn-primary" id="lbg-apply">Điền vào tuần đang mở</button>',
    '          </div>',
    '        </div>',
    '        <div class="status-box" id="lbg-copy-status" role="status">Sẵn sàng sao chép giữa 2 tuần.</div>',
    '        <div class="safety-banner">Không tự bấm Lưu. Thầy/Cô đối chiếu từng dòng rồi tự bấm Ghi / Lưu trên web trường.</div>',
    '      </div>',
    '      <div id="sub-eml" class="card hidden">',
    '        <h3>Nhập Thời khóa biểu từ Email (.eml)</h3>',
    '        <p class="desc">Chọn file <code>.eml</code> nhận được từ email nhà trường. Tự đổi <strong>T. Anh → Tiếng Anh</strong>, <strong>N.văn → Ngữ văn</strong>.</p>',
    '        <input type="file" id="eml-file" accept=".eml,message/rfc822" class="hidden">',
    '        <div class="dropzone" id="eml-dropzone" tabindex="0" role="button" aria-label="Chọn hoặc kéo thả file email .eml">',
    '          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f766e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    '          <span class="dropzone-title" id="eml-drop-title">Bấm để chọn file .eml (hoặc kéo thả vào đây)</span>',
    '          <span class="dropzone-sub">Chọn xong sẽ tự động đọc để Thầy/Cô xem trước ngay</span>',
    '        </div>',
    '        <div class="preview-box hidden" id="eml-preview">',
    '          <div class="preview-meta" id="eml-meta"></div>',
    '          <div class="preview-list" id="eml-list"></div>',
    '        </div>',
    '        <button type="button" class="btn btn-accent" id="eml-apply" disabled>Điền TKB vào Lịch báo giảng</button>',
    '        <div class="status-box" id="eml-status" role="status">Chưa chọn file .eml nào.</div>',
    '        <div class="safety-banner">Các ô đã có sẵn dữ liệu sẽ được giữ nguyên để tránh ghi đè nhầm. Không tự bấm Lưu.</div>',
    '      </div>',
    '    </div>',
    '    <div class="card hidden" id="diag-box">',
    '      <div style="display:flex;justify-content:space-between;align-items:center;">',
    '        <h3>Kiểm tra kỹ thuật trang</h3>',
    '        <button type="button" class="link-btn" id="diag-close">Ẩn</button>',
    '      </div>',
    '      <div class="details-list" id="diag-output" style="margin-top:0;max-height:180px;"></div>',
    '    </div>',
    '  </div>',
    '  <footer class="footer">',
    '    <span>Hỗ trợ: Vũ Sơn Lâm · 0979442250</span>',
    '    <button type="button" class="link-btn" id="btn-diagnose">Kiểm tra kỹ thuật</button>',
    '  </footer>',
    '</section>'
  ].join('\n');

  var $ = function (sel) { return shadow.querySelector(sel); };
  var panel = $('#tlbg-panel');
  var activeMainTab = 'sdb';
  var activeSubTab = 'copy';
  var dockedLeft = false;
  var minimized = false;
  var parsedEml = null;

  try {
    var savedMode = localStorage.getItem(MODE_KEY);
    if (savedMode === 'eml' || savedMode === 'copy') activeSubTab = savedMode;
  } catch (_) {}

  function setMainTab(tabName) {
    activeMainTab = tabName;
    shadow.querySelectorAll('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === tabName;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('#view-sdb').classList.toggle('hidden', tabName !== 'sdb');
    $('#view-lbg').classList.toggle('hidden', tabName !== 'lbg');
  }

  function setSubTab(subName) {
    activeSubTab = subName;
    try { localStorage.setItem(MODE_KEY, subName); } catch (_) {}
    shadow.querySelectorAll('.sub-tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-sub') === subName);
    });
    $('#sub-copy').classList.toggle('hidden', subName !== 'copy');
    $('#sub-eml').classList.toggle('hidden', subName !== 'eml');
  }

  function refreshSavedWeekUI() {
    var box = $('#saved-week-box');
    var captureBtn = $('#lbg-capture');
    var applyBtn = $('#lbg-apply');
    var pack = readSavedWeek();

    if (!pack || !pack.rows) {
      box.className = 'saved-box empty';
      box.innerHTML = '<span>Chưa lưu tuần mẫu nào. Hãy mở tuần đã làm sẵn và bấm <strong>Bước 1</strong>.</span>';
      captureBtn.className = 'btn btn-primary';
      applyBtn.className = 'btn btn-secondary';
      applyBtn.disabled = true;
      return;
    }

    var usableCount = typeof pack.usableCount === 'number'
      ? pack.usableCount
      : pack.rows.filter(function (r) { return r.subject || r.classText || r.lesson; }).length;
    box.className = 'saved-box';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
      '  <div><strong>Đã lưu tuần mẫu: ' + usableCount + ' tiết</strong><br><span>Lưu lúc ' + formatTime(pack.savedAt) + '</span></div>' +
      '  <button type="button" class="btn-danger-outline" id="lbg-clear-ask" style="width:auto;border:1.5px solid #fca5a5;border-radius:4px;">Xóa mẫu</button>' +
      '</div>';

    var askBtn = $('#lbg-clear-ask');
    if (askBtn) {
      askBtn.addEventListener('click', function () {
        $('#clear-confirm').classList.remove('hidden');
      });
    }

    captureBtn.className = 'btn btn-secondary';
    applyBtn.className = 'btn btn-primary';
    applyBtn.disabled = false;
  }

  function applyContext() {
    var ctx = detectContext();
    var dot = $('#ctx-dot');
    var label = $('#ctx-label');
    label.textContent = ctx.label;

    if (ctx.page === 'other') {
      dot.classList.add('warn');
      $('#main-tabs').classList.add('hidden');
      $('#view-other').classList.remove('hidden');
      $('#view-sdb').classList.add('hidden');
      $('#view-lbg').classList.add('hidden');
    } else {
      dot.classList.toggle('warn', ctx.page === 'portal');
      $('#main-tabs').classList.remove('hidden');
      $('#view-other').classList.add('hidden');
      if (ctx.page === 'sdb') setMainTab('sdb');
      else if (ctx.page === 'lbg') setMainTab('lbg');
      else setMainTab(activeMainTab);
    }
    refreshSavedWeekUI();
  }

  function renderStatus(el, kind, titleHtml, detailsArr, stats) {
    el.className = 'status-box' + (kind ? ' ' + kind : '');
    var html = '<div>' + titleHtml + '</div>';
    if (stats) {
      html += '<div class="stats-row">' +
        '<div class="stat" style="color:#15803d;">Thành công: ' + stats.ok + '</div>' +
        '<div class="stat" style="color:' + (stats.warn > 0 ? '#c2410c' : '#475569') + ';">Cần kiểm tra: ' + stats.warn + '</div>' +
        '</div>';
    }
    if (detailsArr && detailsArr.length) {
      html += '<details class="details-toggle"><summary>Xem chi tiết ' + detailsArr.length + ' dòng</summary>' +
        '<div class="details-list"></div></details>';
    }
    el.innerHTML = html;
    if (detailsArr && detailsArr.length) {
      el.querySelector('.details-list').textContent = detailsArr.join('\n');
    }
  }

  // ---------- Gắn sự kiện ----------
  shadow.querySelectorAll('.tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      setMainTab(btn.getAttribute('data-tab'));
    });
  });

  shadow.querySelectorAll('.sub-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      setSubTab(btn.getAttribute('data-sub'));
    });
  });

  $('#btn-redetect').addEventListener('click', applyContext);

  $('#btn-open-school').addEventListener('click', function () {
    window.open('https://truong.dongnai.edu.vn/', '_blank', 'noopener');
  });

  $('#btn-dock').addEventListener('click', function () {
    dockedLeft = !dockedLeft;
    host.style.top = '16px';
    if (dockedLeft) {
      host.style.right = 'auto';
      host.style.left = '16px';
    } else {
      host.style.left = 'auto';
      host.style.right = '16px';
    }
  });

  $('#btn-min').addEventListener('click', function () {
    minimized = !minimized;
    panel.classList.toggle('minimized', minimized);
    $('#btn-min').textContent = minimized ? 'Mở rộng' : 'Thu gọn';
  });

  $('#btn-close').addEventListener('click', function () {
    host.classList.add('hidden');
    host.style.display = 'none';
  });

  // Kéo thả vị trí bảng bằng thanh tiêu đề
  (function enableDrag() {
    var handle = $('#tlbg-drag-handle');
    var dragging = false;
    var startX = 0;
    var startY = 0;
    var origLeft = 0;
    var origTop = 0;

    handle.addEventListener('mousedown', function (e) {
      if (e.target.closest('button')) return;
      dragging = true;
      var rect = host.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      host.style.right = 'auto';
      host.style.left = origLeft + 'px';
      host.style.top = origTop + 'px';
      e.preventDefault();
    });

    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var maxLeft = Math.max(8, window.innerWidth - host.offsetWidth - 8);
      var maxTop = Math.max(8, window.innerHeight - 52);
      var nextLeft = Math.min(maxLeft, Math.max(8, origLeft + (e.clientX - startX)));
      var nextTop = Math.min(maxTop, Math.max(8, origTop + (e.clientY - startY)));
      host.style.left = nextLeft + 'px';
      host.style.top = nextTop + 'px';
    });

    window.addEventListener('mouseup', function () {
      dragging = false;
    });
  })();

  // Chạy Sổ đầu bài
  $('#sdb-run').addEventListener('click', function () {
    var btn = $('#sdb-run');
    var status = $('#sdb-status');
    btn.disabled = true;
    try {
      var r = runSdbFill();
      if (r.ok) {
        renderStatus(status, r.count > 0 ? 'ok' : 'warn', '<strong>' + r.message + '</strong>');
      } else {
        renderStatus(status, 'err', r.message);
      }
    } catch (e) {
      renderStatus(status, 'err', 'Có lỗi xảy ra: ' + ((e && e.message) || e));
    } finally {
      btn.disabled = false;
    }
  });

  // Lịch báo giảng: Lấy tuần mẫu
  $('#lbg-capture').addEventListener('click', function () {
    var status = $('#lbg-copy-status');
    var r = runLbgWork('capture', null);
    if (!r.ok) {
      renderStatus(status, 'err', r.error);
      return;
    }
    writeSavedWeek(r.pack);
    refreshSavedWeekUI();
    renderStatus(
      status,
      'ok',
      '<strong>Đã lấy xong dữ liệu tuần mẫu (' + r.usableCount + ' tiết có dữ liệu / ' + r.rowCount + ' dòng).</strong><br>Bây giờ Thầy/Cô chuyển sang tuần mới rồi bấm <strong>Bước 2</strong> nhé.'
    );
  });

  // Lịch báo giảng: Điền sang tuần mới
  $('#lbg-apply').addEventListener('click', function () {
    var status = $('#lbg-copy-status');
    var pack = readSavedWeek();
    if (!pack) {
      renderStatus(status, 'warn', 'Chưa có dữ liệu tuần mẫu. Hãy thực hiện Bước 1 trước.');
      return;
    }
    var r = runLbgWork('apply', pack);
    if (!r.ok) {
      renderStatus(status, 'err', r.error);
      return;
    }
    renderStatus(
      status,
      r.warnCount > 0 ? 'warn' : 'ok',
      '<strong>Đã xử lý ' + r.total + ' dòng từ tuần mẫu.</strong> Hãy kiểm tra lại bảng và bấm Lưu của trường.',
      r.details,
      { ok: r.okCount, warn: r.warnCount }
    );
  });

  $('#clear-yes').addEventListener('click', function () {
    clearSavedWeek();
    $('#clear-confirm').classList.add('hidden');
    refreshSavedWeekUI();
    renderStatus($('#lbg-copy-status'), '', 'Đã xóa dữ liệu tuần mẫu đã lưu.');
  });

  $('#clear-no').addEventListener('click', function () {
    $('#clear-confirm').classList.add('hidden');
  });

  // Nhập file .eml
  function handleEmlFile(file) {
    if (!file) return;
    var status = $('#eml-status');
    var preview = $('#eml-preview');
    var applyBtn = $('#eml-apply');
    $('#eml-drop-title').textContent = 'Đã chọn: ' + file.name;
    renderStatus(status, '', 'Đang đọc file thời khóa biểu…');

    file.text().then(function (raw) {
      var r = parseEmlSchedule(raw);
      if (!r.ok) {
        parsedEml = null;
        preview.classList.add('hidden');
        applyBtn.disabled = true;
        renderStatus(status, 'err', r.error);
        return;
      }
      parsedEml = r;
      preview.classList.remove('hidden');
      $('#eml-meta').innerHTML =
        '<strong>Giáo viên:</strong> ' + (r.teacher || 'Chưa nhận diện') + '<br>' +
        '<strong>Ngày áp dụng:</strong> ' + (r.date || 'Chưa nhận diện') + '<br>' +
        '<strong>Số tiết đọc được:</strong> ' + r.rows.length + ' tiết';

      var listEl = $('#eml-list');
      listEl.innerHTML = '';
      r.rows.forEach(function (x, i) {
        var item = document.createElement('div');
        item.className = 'preview-item';
        var left = document.createElement('span');
        left.textContent = (i + 1) + '. ' + x.thu + ' · ' + x.buoi + ' T' + x.tiet;
        var right = document.createElement('strong');
        right.textContent = x.lop + ' – ' + x.monHoc;
        item.appendChild(left);
        item.appendChild(right);
        listEl.appendChild(item);
      });

      applyBtn.disabled = !r.rows.length;
      renderStatus(
        status,
        r.rows.length ? 'ok' : 'warn',
        r.rows.length
          ? 'Đã đọc xong <strong>' + r.rows.length + ' tiết</strong>. Thầy/Cô xem trước ở trên rồi bấm nút màu cam bên dưới để điền.'
          : 'Không tách được tiết dạy nào trong email này.'
      );
    }).catch(function (e) {
      parsedEml = null;
      preview.classList.add('hidden');
      applyBtn.disabled = true;
      renderStatus(status, 'err', 'Không đọc được file: ' + ((e && e.message) || e));
    });
  }

  var fileInput = $('#eml-file');
  var dropzone = $('#eml-dropzone');
  dropzone.addEventListener('click', function () { fileInput.click(); });
  dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) handleEmlFile(fileInput.files[0]);
  });
  dropzone.addEventListener('dragover', function (e) {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', function () {
    dropzone.classList.remove('dragover');
  });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleEmlFile(e.dataTransfer.files[0]);
    }
  });

  $('#eml-apply').addEventListener('click', function () {
    var status = $('#eml-status');
    var btn = $('#eml-apply');
    if (!parsedEml || !parsedEml.rows || !parsedEml.rows.length) {
      renderStatus(status, 'warn', 'Hãy chọn file .eml trước khi điền.');
      return;
    }
    btn.disabled = true;
    try {
      var r = importEmailSchedule(parsedEml.rows);
      if (!r.ok) {
        renderStatus(status, 'err', r.error);
      } else {
        var lines = r.details.map(function (d) {
          if (d.issue) return 'Dòng ' + d.dong + ' | ' + (d.buoi || '') + ' T' + (d.tiet || '') + ' | ' + d.lop + ' - ' + d.mon + ': ' + d.issue;
          return 'Dòng ' + d.dong + ' | ' + d.buoi + ' T' + d.tiet + ' | ' + d.lop + ' - ' + d.mon + ' → CV: ' + d.congviec + '; Môn: ' + d.mon_kq + '; Lớp: ' + d.lop_kq;
        });
        renderStatus(
          status,
          r.failedCount > 0 ? 'warn' : 'ok',
          '<strong>Hoàn tất xử lý ' + r.total + ' tiết từ TKB.</strong> Hãy đối chiếu trên bảng rồi tự bấm Lưu.',
          lines,
          { ok: r.successCount, warn: r.failedCount }
        );
      }
    } finally {
      btn.disabled = false;
    }
  });

  // Kiểm tra kỹ thuật (ẩn mặc định để không làm rối giáo viên)
  $('#btn-diagnose').addEventListener('click', function () {
    var box = $('#diag-box');
    var out = $('#diag-output');
    box.classList.remove('hidden');
    var r = runLbgWork('diagnose', null);
    out.textContent = r.ok ? r.report : (r.error || 'Không có dữ liệu kiểm tra.');
  });

  $('#diag-close').addEventListener('click', function () {
    $('#diag-box').classList.add('hidden');
  });

  // Khởi tạo trạng thái ban đầu
  setSubTab(activeSubTab);
  applyContext();

  window.__TLBG_STATE__ = true;
  window.__TLBG_TOGGLE__ = function (forceOpen) {
    if (forceOpen || host.style.display === 'none') {
      host.style.display = 'block';
      host.classList.remove('hidden');
      minimized = false;
      panel.classList.remove('minimized');
      $('#btn-min').textContent = 'Thu gọn';
      applyContext();
      return;
    }
    minimized = !minimized;
    panel.classList.toggle('minimized', minimized);
    $('#btn-min').textContent = minimized ? 'Mở rộng' : 'Thu gọn';
  };
})();
