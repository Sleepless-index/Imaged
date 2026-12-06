(function(){
"use strict";

var el = {
  wrap:        document.getElementById('wrap'),
  dropzone:    document.getElementById('dropzone'),
  dzTitle:     document.getElementById('dzTitle'),
  fileInput:   document.getElementById('fileInput'),
  workspace:   document.getElementById('workspace'),
  queue:       document.getElementById('queue'),
  queueCount:  document.getElementById('queueCount'),
  clearBtn:    document.getElementById('clearBtn'),
  previewPos:  document.getElementById('previewPos'),
  preview:     document.getElementById('preview'),
  viewBar:     document.getElementById('viewBar'),
  viewSeg:     document.getElementById('viewSeg'),
  cmpBox:      document.getElementById('cmpBox'),
  cmpBefore:   document.getElementById('cmpBefore'),
  cmpAfter:    document.getElementById('cmpAfter'),
  cmpTagL:     document.getElementById('cmpTagL'),
  cmpTagR:     document.getElementById('cmpTagR'),
  cmpHandle:   document.getElementById('cmpHandle'),
  presets:     document.getElementById('presets'),
  sizeVal:     document.getElementById('sizeVal'),
  previewMeta: document.getElementById('previewMeta'),
  infoList:    document.getElementById('infoList'),
  exifCard:    document.getElementById('exifCard'),
  exifList:    document.getElementById('exifList'),
  convertScope:document.getElementById('convertScope'),
  formatSeg:   document.getElementById('formatSeg'),
  qualityField:document.getElementById('qualityField'),
  quality:     document.getElementById('quality'),
  qualityVal:  document.getElementById('qualityVal'),
  maxdim:      document.getElementById('maxdim'),
  convertBtn:  document.getElementById('convertBtn'),
  convertLabel:document.getElementById('convertLabel'),
  result:      document.getElementById('result'),
  resBig:      document.getElementById('resBig'),
  resSub:      document.getElementById('resSub'),
  resultInfo:  document.getElementById('resultInfo'),
  downloadBtn: document.getElementById('downloadBtn'),
  downloadLabel:document.getElementById('downloadLabel'),
  shareBtn:    document.getElementById('shareBtn'),
  toast:       document.getElementById('toast')
};

/* items: { id, file, url, img, fmt, w, h, transparent, exif, row, result, busy }
   result: { blob, url, name, w, h } */
var state = { items:[], sel:null, format:null, mode:'compare', nextId:1, converting:false,
              zipBlob:null, zipUrl:null };

var ICON_X  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
var ICON_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 11l5 5 5-5M4 21h16"/></svg>';

/* ---------------- Helpers ---------------- */
function formatBytes(b){
  if (!b) return '0 B';
  if (b < 1024) return b + ' B';
  var u = ['KB','MB','GB'], i = -1;
  do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
  return (b < 10 ? b.toFixed(2) : b.toFixed(1)) + ' ' + u[i];
}
function gcd(a,b){ return b ? gcd(b, a % b) : a; }
function ratio(w,h){
  var g = gcd(w,h) || 1, a = w/g, b = h/g;
  if (a > 40 || b > 40) return (w/h).toFixed(2) + ' : 1';
  return a + ' : ' + b;
}
var toastTimer;
function toast(msg){
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ el.toast.classList.remove('show'); }, 2600);
}
function plural(n, word){ return n + ' ' + word + (n === 1 ? '' : 's'); }
function loadImage(url){
  return new Promise(function(res, rej){
    var im = new Image();
    im.onload = function(){ res(im); };
    im.onerror = function(){ rej(new Error('decode')); };
    im.src = url;
  });
}
function row(container, label, value, cls){
  var r = document.createElement('div');
  r.className = 'row';
  var l = document.createElement('span');
  l.className = 'row-label';
  l.textContent = label;
  var v = document.createElement('span');
  v.className = 'row-value' + (cls ? ' ' + cls : '');
  v.textContent = value;
  r.appendChild(l);
  r.appendChild(v);
  container.appendChild(r);
}
function pctText(from, to){
  var pct = from > 0 ? ((to - from) / from) * 100 : 0;
  if (Math.abs(pct) < 0.5) return { text:'Same size', cls:'', pct:pct };
  if (pct < 0) return { text:'−' + Math.abs(pct).toFixed(1) + '%', cls:'good', pct:pct };
  return { text:'+' + pct.toFixed(1) + '%', cls:'bad', pct:pct };
}
function selected(){
  for (var i = 0; i < state.items.length; i++) if (state.items[i].id === state.sel) return state.items[i];
  return null;
}

/* ---------------- Format sniffing ---------------- */
function sniffFormat(file){
  return file.slice(0, 32).arrayBuffer().then(function(buf){
    var head = new Uint8Array(buf);
    var hex = '', asc = '';
    for (var i = 0; i < head.length; i++){
      var h = head[i].toString(16);
      hex += h.length < 2 ? '0' + h : h;
      asc += String.fromCharCode(head[i]);
    }

    if (hex.indexOf('89504e470d0a1a0a') === 0) return {name:'PNG', mime:'image/png', alpha:true};
    if (hex.indexOf('ffd8ff') === 0)           return {name:'JPEG', mime:'image/jpeg', alpha:false};
    if (asc.indexOf('GIF87a') === 0 || asc.indexOf('GIF89a') === 0)
                                               return {name:'GIF', mime:'image/gif', alpha:true};
    if (asc.indexOf('RIFF') === 0 && asc.slice(8,12) === 'WEBP')
                                               return {name:'WebP', mime:'image/webp', alpha:true};
    if (asc.slice(4,8) === 'ftyp'){
      var brand = asc.slice(8,12);
      if (brand === 'avif' || brand === 'avis') return {name:'AVIF', mime:'image/avif', alpha:true};
      if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(brand))
        return {name:'HEIC', mime:'image/heic', alpha:true};
    }
    if (hex.indexOf('424d') === 0)             return {name:'BMP', mime:'image/bmp', alpha:false};
    if (hex.indexOf('00000100') === 0)         return {name:'ICO', mime:'image/x-icon', alpha:true};
    if (hex.indexOf('49492a00') === 0 || hex.indexOf('4d4d002a') === 0)
                                               return {name:'TIFF', mime:'image/tiff', alpha:true};

    var m = file.type || '';
    return {
      name: m ? (m.split('/')[1] || 'Unknown').toUpperCase().replace('SVG+XML','SVG') : 'Unknown',
      mime: m || 'unknown',
      alpha: /png|webp|gif|svg|avif|icon|tiff/.test(m)
    };
  }).catch(function(){
    return {name:'Unknown', mime:file.type || 'unknown', alpha:false};
  });
}

/* ---------------- Transparency ---------------- */
function hasAlpha(img, w, h){
  try{
    var max = 140, s = Math.min(1, max / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var ctx = c.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(img, 0, 0, cw, ch);
    var d = ctx.getImageData(0, 0, cw, ch).data;
    for (var i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }catch(e){ return false; }
}

/* ---------------- EXIF (JPEG) ---------------- */
var TYPE_SIZE = {1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8};

function readValue(dv, entry, little, tiffStart){
  var type = entry.type, num = entry.num, valOff = entry.valOff;
  if (!num || num > 4096) return undefined;
  var unit = TYPE_SIZE[type];
  if (!unit) return undefined;
  var total = unit * num;
  var ptr = total <= 4 ? valOff : tiffStart + dv.getUint32(valOff, little);
  if (ptr < 0 || ptr + total > dv.byteLength) return undefined;

  if (type === 2){
    var s = '';
    for (var i = 0; i < num; i++){
      var c = dv.getUint8(ptr + i);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s.trim() || undefined;
  }
  if (type === 3) return num === 1 ? dv.getUint16(ptr, little)
    : Array.from({length:num}, function(_, i){ return dv.getUint16(ptr + i*2, little); });
  if (type === 4) return num === 1 ? dv.getUint32(ptr, little)
    : Array.from({length:num}, function(_, i){ return dv.getUint32(ptr + i*4, little); });
  if (type === 5 || type === 10){
    var out = [];
    for (var j = 0; j < num; j++){
      var n = type === 5 ? dv.getUint32(ptr + j*8, little) : dv.getInt32(ptr + j*8, little);
      var d = type === 5 ? dv.getUint32(ptr + j*8 + 4, little) : dv.getInt32(ptr + j*8 + 4, little);
      out.push(d ? n/d : 0);
    }
    return num === 1 ? out[0] : out;
  }
  if (type === 1 || type === 7)
    return Array.from({length:num}, function(_, i){ return dv.getUint8(ptr + i); });
  if (type === 9) return num === 1 ? dv.getInt32(ptr, little)
    : Array.from({length:num}, function(_, i){ return dv.getInt32(ptr + i*4, little); });
  return undefined;
}

function parseExif(buffer){
  try{
    var dv = new DataView(buffer);
    if (dv.byteLength < 8 || dv.getUint16(0, false) !== 0xFFD8) return null;

    var off = 2, exifStart = -1;
    while (off + 4 <= dv.byteLength){
      var marker = dv.getUint16(off, false);
      if ((marker & 0xFF00) !== 0xFF00) break;
      if (marker === 0xFFDA || marker === 0xFFD9) break;
      var size = dv.getUint16(off + 2, false);
      if (size < 2) break;
      if (marker === 0xFFE1 && off + 10 <= dv.byteLength &&
          dv.getUint32(off + 4, false) === 0x45786966 &&
          dv.getUint16(off + 8, false) === 0x0000){
        exifStart = off + 10;
        break;
      }
      off += 2 + size;
    }
    if (exifStart < 0) return null;

    var mark = dv.getUint16(exifStart, false);
    var little = mark === 0x4949;
    if (!little && mark !== 0x4D4D) return null;
    if (dv.getUint16(exifStart + 2, little) !== 42) return null;

    var tiffStart = exifStart;
    function readIFD(rel){
      var base = tiffStart + rel;
      if (base + 2 > dv.byteLength) return {};
      var count = dv.getUint16(base, little), map = {};
      for (var i = 0; i < count; i++){
        var e = base + 2 + i * 12;
        if (e + 12 > dv.byteLength) break;
        map[dv.getUint16(e, little)] = {
          type: dv.getUint16(e + 2, little),
          num:  dv.getUint32(e + 4, little),
          valOff: e + 8
        };
      }
      return map;
    }
    function pick(map, tag){
      return map[tag] ? readValue(dv, map[tag], little, tiffStart) : undefined;
    }

    var ifd0 = readIFD(dv.getUint32(exifStart + 4, little));
    var out = {
      Make:        pick(ifd0, 0x010F),
      Model:       pick(ifd0, 0x0110),
      Orientation: pick(ifd0, 0x0112),
      Software:    pick(ifd0, 0x0131),
      DateTime:    pick(ifd0, 0x0132),
      Description: pick(ifd0, 0x010E),
      GPS:         !!ifd0[0x8825]
    };

    if (ifd0[0x8769]){
      var ptr = pick(ifd0, 0x8769);
      if (typeof ptr === 'number' && ptr > 0){
        var ex = readIFD(ptr);
        out.ExposureTime     = pick(ex, 0x829A);
        out.FNumber          = pick(ex, 0x829D);
        out.ISO              = pick(ex, 0x8827);
        out.DateTimeOriginal = pick(ex, 0x9003);
        out.FocalLength      = pick(ex, 0x920A);
        out.LensModel        = pick(ex, 0xA434);
      }
    }
    return out;
  }catch(e){ return null; }
}

var ORIENT = {1:'Normal',2:'Mirrored',3:'Rotated 180°',4:'Mirrored vertical',
              5:'Mirrored + 90°',6:'Rotated 90° CW',7:'Mirrored + 270°',8:'Rotated 270° CW'};

function fmtExifDate(s){
  if (typeof s !== 'string') return null;
  var m = s.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  return m ? m[1]+'-'+m[2]+'-'+m[3]+' '+m[4]+':'+m[5]+':'+m[6] : s;
}
function fmtExposure(t){
  if (typeof t !== 'number' || !isFinite(t) || t <= 0) return null;
  return t >= 1 ? (t % 1 ? t.toFixed(1) : t) + ' s' : '1/' + Math.round(1/t) + ' s';
}
function round(n, d){ return Math.round(n * Math.pow(10, d)) / Math.pow(10, d); }

function renderExif(exif){
  var items = [];
  function push(l, v, c){ if (v !== undefined && v !== null && v !== '') items.push([l, v, c]); }

  if (exif){
    push('Camera', exif.Make);
    push('Model', exif.Model);
    push('Lens', exif.LensModel);
    push('Taken', fmtExifDate(exif.DateTimeOriginal || exif.DateTime));
    push('Exposure', fmtExposure(exif.ExposureTime));
    push('Aperture', typeof exif.FNumber === 'number' ? 'ƒ/' + round(exif.FNumber, 1) : null);
    push('ISO', typeof exif.ISO === 'number' ? String(exif.ISO) : null);
    push('Focal length', typeof exif.FocalLength === 'number' ? round(exif.FocalLength, 0) + ' mm' : null);
    push('Orientation', ORIENT[exif.Orientation]);
    push('Software', exif.Software);
    push('Description', exif.Description);
    push('Location', exif.GPS ? 'GPS embedded' : null, 'bad');
  }

  if (!items.length){ el.exifCard.hidden = true; return; }
  el.exifList.innerHTML = '';
  items.forEach(function(p){ row(el.exifList, p[0], p[1], p[2]); });
  el.exifCard.hidden = false;
}

/* ---------------- Format support ---------------- */
var FORMATS = [
  {mime:'image/png',  ext:'png'},
  {mime:'image/jpeg', ext:'jpg'},
  {mime:'image/webp', ext:'webp'},
  {mime:'image/avif', ext:'avif'}
];
var LABEL = {'image/png':'PNG','image/jpeg':'JPEG','image/webp':'WebP','image/avif':'AVIF'};
var EXT   = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/avif':'avif'};

function canEncode(mime){
  return new Promise(function(res){
    var c = document.createElement('canvas');
    c.width = c.height = 2;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#f00';
    ctx.fillRect(0, 0, 2, 2);
    try{
      c.toBlob(function(b){ res(!!b && b.type === mime); }, mime, 0.9);
    }catch(e){ res(false); }
  });
}

var supportedFormats = null;

function detectFormats(){
  if (supportedFormats) return Promise.resolve(supportedFormats);
  var out = [];
  return FORMATS.reduce(function(p, f){
    return p.then(function(){
      return canEncode(f.mime).then(function(ok){ if (ok) out.push(f); });
    });
  }, Promise.resolve()).then(function(){
    supportedFormats = out;
    return out;
  });
}

/* ---------------- Segmented control ---------------- */
function moveThumb(seg){
  if (!seg || !seg.querySelector) seg = null;
  if (!seg){ moveThumb(el.formatSeg); moveThumb(el.viewSeg); return; }
  var thumb = seg.querySelector('.seg-thumb');
  var active = seg.querySelector('.seg-btn.active');
  if (!thumb) return;
  if (!active){ thumb.style.width = '0px'; return; }
  thumb.style.width = active.offsetWidth + 'px';
  thumb.style.transform = 'translateX(' + active.offsetLeft + 'px)';
}

function selectFormat(mime){
  if (state.format !== mime) invalidateResults();
  state.format = mime;
  var btns = el.formatSeg.querySelectorAll('.seg-btn');
  for (var i = 0; i < btns.length; i++){
    btns[i].classList.toggle('active', btns[i].dataset.mime === mime);
  }
  moveThumb(el.formatSeg);
  syncQuality();
}

function renderSegments(list){
  var seg = el.formatSeg;
  var old = seg.querySelectorAll('.seg-btn');
  for (var i = 0; i < old.length; i++) old[i].remove();

  list.forEach(function(f){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-btn';
    b.dataset.mime = f.mime;
    b.textContent = LABEL[f.mime] || f.mime;
    b.addEventListener('click', function(){ selectFormat(f.mime); });
    seg.appendChild(b);
  });
  requestAnimationFrame(function(){ moveThumb(el.formatSeg); });
}

function syncQuality(){
  var m = state.format;
  var lossy = (m === 'image/jpeg' || m === 'image/webp' || m === 'image/avif');
  el.qualityField.hidden = !lossy;
}

function pickDefaultFormat(fmt){
  var preferred = null;
  if (fmt.mime === 'image/png' || fmt.mime === 'image/jpeg') preferred = 'image/webp';
  else if (fmt.mime === 'image/webp') preferred = 'image/jpeg';

  return detectFormats().then(function(list){
    renderSegments(list);
    var def = preferred && list.some(function(f){ return f.mime === preferred; })
      ? preferred
      : (list.some(function(f){ return f.mime === 'image/webp'; }) ? 'image/webp'
        : (list[0] ? list[0].mime : null));
    if (def) selectFormat(def);
    else toast('No output format supported');
  });
}

/* ---------------- Queue UI ---------------- */
function createRow(item){
  var r = document.createElement('div');
  r.className = 'item';
  r.setAttribute('role', 'button');
  r.tabIndex = 0;

  var th = document.createElement('div');
  th.className = 'thumb';
  var im = document.createElement('img');
  im.alt = '';
  im.src = item.url;
  th.appendChild(im);

  var main = document.createElement('div');
  main.className = 'item-main';
  var nm = document.createElement('div');
  nm.className = 'item-name';
  nm.textContent = item.file.name || 'Untitled';
  var mt = document.createElement('div');
  mt.className = 'item-meta';
  main.appendChild(nm);
  main.appendChild(mt);

  var end = document.createElement('div');
  end.className = 'item-end';

  r.appendChild(th);
  r.appendChild(main);
  r.appendChild(end);

  r.addEventListener('click', function(){ selectItem(item.id); });
  r.addEventListener('keydown', function(e){
    if (e.target !== r) return;
    if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); selectItem(item.id); }
  });

  item.row = { root:r, meta:mt, end:end };
  updateRow(item);
  return r;
}

function updateRow(item){
  var r = item.row;
  r.root.classList.toggle('sel', item.id === state.sel);

  /* meta */
  r.meta.textContent = '';
  if (item.result){
    var d = pctText(item.file.size, item.result.blob.size);
    var b = document.createElement('b');
    b.textContent = formatBytes(item.result.blob.size);
    r.meta.appendChild(b);
    var s = document.createElement('span');
    s.className = d.cls;
    s.textContent = '  ' + d.text;
    r.meta.appendChild(s);
    r.meta.appendChild(document.createTextNode(
      '  · was ' + formatBytes(item.file.size)));
  } else {
    r.meta.textContent = item.w + ' × ' + item.h + ' · ' + item.fmt.name + ' · ' + formatBytes(item.file.size);
  }

  /* trailing controls */
  r.end.innerHTML = '';
  if (item.busy){
    var sp = document.createElement('div');
    sp.className = 'spinner';
    r.end.appendChild(sp);
  } else if (item.result){
    var a = document.createElement('a');
    a.className = 'icon-btn dl';
    a.href = item.result.url;
    a.setAttribute('download', item.result.name);
    a.setAttribute('aria-label', 'Download ' + item.result.name);
    a.innerHTML = ICON_DL;
    a.addEventListener('click', function(e){ e.stopPropagation(); });
    r.end.appendChild(a);
  }
  if (!item.busy){
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'icon-btn';
    x.setAttribute('aria-label', 'Remove ' + (item.file.name || 'image'));
    x.innerHTML = ICON_X;
    x.addEventListener('click', function(e){ e.stopPropagation(); removeItem(item.id); });
    r.end.appendChild(x);
  }
}

function refreshChrome(){
  var n = state.items.length;
  var has = n > 0;
  el.workspace.hidden = !has;
  el.wrap.classList.toggle('is-empty', !has);
  el.dropzone.classList.toggle('compact', has);
  el.dzTitle.textContent = has ? 'Add Images' : 'Select Images';

  el.queueCount.textContent = n > 1 ? n : '';
  el.clearBtn.hidden = n < 2;
  el.convertLabel.textContent = n > 1 ? 'Convert ' + n + ' Images' : 'Convert';
  el.convertScope.textContent = n > 1 ? 'All ' + n : '';
  el.previewPos.textContent = '';
  if (n > 1){
    var idx = state.items.indexOf(selected());
    if (idx >= 0) el.previewPos.textContent = (idx + 1) + ' of ' + n;
  }
}

/* ---------------- Selection / Inspector ---------------- */
/* ---------------- Preview modes / compare ---------------- */
function setPos(p){
  p = Math.max(0, Math.min(100, p));
  el.cmpBox.style.setProperty('--pos', p + '%');
  el.cmpHandle.setAttribute('aria-valuenow', String(Math.round(p)));
}
function posFromEvent(e){
  var r = el.cmpBox.getBoundingClientRect();
  return r.width ? ((e.clientX - r.left) / r.width) * 100 : 50;
}

function setPills(list){
  el.previewMeta.innerHTML = '';
  list.forEach(function(t, i){
    var s = document.createElement('span');
    var kind = typeof t === 'string' ? '' : t.cls;
    var txt = typeof t === 'string' ? t : t.text;
    s.className = 'pill' + (kind ? ' ' + kind : '');
    s.textContent = txt;
    s.style.animationDelay = (i * 45) + 'ms';
    el.previewMeta.appendChild(s);
  });
}

function showSingle(src){
  el.cmpBox.hidden = true;
  el.preview.hidden = false;
  el.preview.classList.remove('loaded');
  el.preview.onload = function(){ el.preview.classList.add('loaded'); };
  el.preview.src = src;
  if (el.preview.complete && el.preview.naturalWidth) el.preview.classList.add('loaded');
}

function renderPreview(item){
  var res = item.result;
  el.viewBar.hidden = !res;
  var mode = res ? state.mode : 'original';

  var btns = el.viewSeg.querySelectorAll('.seg-btn');
  for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].dataset.mode === mode);
  if (res) requestAnimationFrame(function(){ moveThumb(el.viewSeg); });

  var orig = [item.w + ' × ' + item.h, item.fmt.name, formatBytes(item.file.size)];
  if (item.transparent) orig.push({text:'Alpha', cls:'accent'});
  if (item.exif && item.exif.GPS) orig.push({text:'GPS', cls:'warn'});

  if (mode === 'converted'){
    showSingle(res.url);
    setPills([res.w + ' × ' + res.h, LABEL[res.blob.type] || res.blob.type, formatBytes(res.blob.size),
              {text:'Metadata removed', cls:'accent'}]);
  } else if (mode === 'compare'){
    el.preview.hidden = true;
    el.cmpBox.hidden = false;
    el.cmpBox.style.setProperty('--ar', item.w / item.h);
    el.cmpBefore.src = item.url;
    el.cmpAfter.src = res.url;
    el.cmpTagL.textContent = 'Original · ' + formatBytes(item.file.size);
    el.cmpTagR.textContent = (LABEL[res.blob.type] || 'Converted') + ' · ' + formatBytes(res.blob.size);
    setPos(50);
    setPills(orig);
  } else {
    showSingle(item.url);
    setPills(orig);
  }
}

function setMode(mode){
  state.mode = mode;
  var item = selected();
  if (item) renderPreview(item);
}

/* ---------------- Size presets ---------------- */
function syncPresets(){
  var v = parseInt(el.maxdim.value, 10) || 0;
  var btns = el.presets.querySelectorAll('.chip');
  for (var i = 0; i < btns.length; i++){
    btns[i].classList.toggle('on', parseInt(btns[i].dataset.size, 10) === v);
  }
  el.sizeVal.textContent = v ? v + ' px' : 'Original';
}

function selectItem(id){
  state.sel = id;
  var item = selected();
  for (var i = 0; i < state.items.length; i++) updateRow(state.items[i]);
  refreshChrome();
  if (!item) return;

  renderPreview(item);

  var file = item.file, fmt = item.fmt, w = item.w, h = item.h;

  el.infoList.innerHTML = '';
  row(el.infoList, 'Name', file.name || 'Untitled');
  row(el.infoList, 'Format', fmt.name + (fmt.mime !== 'unknown' ? ' · ' + fmt.mime : ''));
  row(el.infoList, 'File size', formatBytes(file.size) + ' (' + file.size.toLocaleString() + ' B)');
  row(el.infoList, 'Dimensions', w + ' × ' + h + ' px');
  row(el.infoList, 'Megapixels', (w * h / 1e6).toFixed(2) + ' MP');
  row(el.infoList, 'Aspect ratio', ratio(w, h));
  row(el.infoList, 'Transparency', item.transparent ? 'Yes' : 'No', item.transparent ? 'good' : '');
  row(el.infoList, 'MIME type', file.type || 'Not reported');
  row(el.infoList, 'Modified', file.lastModified
      ? new Date(file.lastModified).toLocaleString() : 'Unknown');
  if (item.result){
    var d = pctText(file.size, item.result.blob.size);
    row(el.infoList, 'Converted', LABEL[state.format] + ' · ' + formatBytes(item.result.blob.size) +
        ' (' + d.text + ')', d.cls);
  }

  renderExif(item.exif);
}

function removeItem(id){
  var idx = -1;
  for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id){ idx = i; break; }
  if (idx < 0) return;
  var item = state.items[idx];
  if (item.busy) return;

  freeItem(item);
  item.row.root.remove();
  state.items.splice(idx, 1);
  dropZip();

  if (!state.items.length){ resetAll(); return; }
  if (state.sel === id){
    var next = state.items[Math.min(idx, state.items.length - 1)];
    selectItem(next.id);
  } else {
    selectItem(state.sel);
  }
  updateResultCard();
}

function freeItem(item){
  if (item.url) URL.revokeObjectURL(item.url);
  if (item.result) URL.revokeObjectURL(item.result.url);
  item.url = null;
  item.result = null;
}

function resetAll(){
  state.items.forEach(freeItem);
  state.items = [];
  state.sel = null;
  dropZip();
  el.queue.innerHTML = '';
  el.result.hidden = true;
  el.shareBtn.hidden = true;
  el.exifCard.hidden = true;
  el.preview.removeAttribute('src');
  refreshChrome();
}

/* ---------------- Adding files ---------------- */
function isImageFile(file){
  return /^image\//.test(file.type) ||
         /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico|tiff?|heic|heif)$/i.test(file.name || '');
}

function buildItem(file){
  var url = URL.createObjectURL(file);
  return loadImage(url).then(function(img){
    return sniffFormat(file).then(function(fmt){
      var w = img.naturalWidth, h = img.naturalHeight;
      var item = {
        id: state.nextId++, file:file, url:url, img:img, fmt:fmt, w:w, h:h,
        transparent: fmt.alpha ? hasAlpha(img, w, h) : false,
        exif: null, row:null, result:null, busy:false
      };
      if (/jpe?g/i.test(fmt.mime) || file.type === 'image/jpeg'){
        return file.slice(0, Math.min(file.size, 256 * 1024)).arrayBuffer()
          .then(function(buf){ item.exif = parseExif(buf); })
          .catch(function(){})
          .then(function(){ return item; });
      }
      return item;
    });
  }).catch(function(e){
    URL.revokeObjectURL(url);
    throw e;
  });
}

function addFiles(list){
  var all = Array.prototype.slice.call(list || []);
  var files = all.filter(isImageFile);
  if (!files.length){ toast(all.length ? 'Not an image file' : 'Nothing to add'); return; }

  var added = [], failed = 0;
  var chain = files.reduce(function(p, f){
    return p.then(function(){
      return buildItem(f).then(function(item){
        added.push(item);
      }, function(e){
        console.error(e);
        failed++;
      });
    });
  }, Promise.resolve());

  chain.then(function(){
    if (!added.length){ toast(failed > 1 ? 'Could not decode these images' : 'Could not decode this image'); return; }

    var hadNone = state.items.length === 0;
    invalidateResults();
    added.forEach(function(item){
      state.items.push(item);
      el.queue.appendChild(createRow(item));
    });

    var first = added[0];
    selectItem(hadNone || !selected() ? first.id : state.sel);
    /* focus the newest addition if the user is adding to an existing queue */
    if (!hadNone){
      selectItem(first.id);
      first.row.root.scrollIntoView({behavior:'smooth', block:'nearest'});
    }

    var p = state.format ? Promise.resolve() : pickDefaultFormat(first.fmt);
    return p.then(function(){
      if (hadNone) el.previewMeta.scrollIntoView({behavior:'smooth', block:'nearest'});
      if (failed) toast(plural(added.length, 'image') + ' added · ' + failed + ' skipped');
      else if (added.length > 1) toast(plural(added.length, 'image') + ' added');
    });
  });
}

/* ---------------- Results ---------------- */
function dropZip(){
  if (state.zipUrl) URL.revokeObjectURL(state.zipUrl);
  state.zipBlob = null;
  state.zipUrl = null;
}

function invalidateResults(){
  var any = false;
  state.items.forEach(function(it){
    if (it.result){
      URL.revokeObjectURL(it.result.url);
      it.result = null;
      any = true;
      updateRow(it);
    }
  });
  dropZip();
  if (any){
    state.mode = 'compare';
    el.result.hidden = true;
    el.shareBtn.hidden = true;
    var cur = selected();
    if (cur) selectItem(cur.id);
  }
}

function updateResultCard(){
  var done = state.items.filter(function(it){ return it.result; });
  if (!done.length){ el.result.hidden = true; el.shareBtn.hidden = true; return; }

  var before = 0, after = 0;
  done.forEach(function(it){ before += it.file.size; after += it.result.blob.size; });
  var d = pctText(before, after);

  el.resBig.textContent = d.text === 'Same size' ? '±0%' : d.text;
  el.resBig.className = 'res-big ' + d.cls;
  el.resSub.textContent = formatBytes(before) + ' → ' + formatBytes(after);

  el.resultInfo.innerHTML = '';
  var stats = [
    ['Images', String(done.length)],
    ['Format', LABEL[state.format] || state.format]
  ];
  if (done.length === 1) stats.push(['Dimensions', done[0].result.w + ' × ' + done[0].result.h + ' px']);
  else stats.push(['Saved', after < before ? formatBytes(before - after) : '—']);
  stats.push(['Metadata', 'Removed', 'good']);
  stats.forEach(function(s){
    var a = document.createElement('span');
    a.textContent = s[0];
    var b = document.createElement('strong');
    b.textContent = s[1];
    if (s[2]) b.className = s[2];
    el.resultInfo.appendChild(a);
    el.resultInfo.appendChild(b);
  });

  if (done.length === 1){
    el.downloadBtn.href = done[0].result.url;
    el.downloadBtn.setAttribute('download', done[0].result.name);
    el.downloadLabel.textContent = 'Download';
  } else {
    el.downloadBtn.href = '#';
    el.downloadBtn.removeAttribute('download');
    el.downloadLabel.textContent = 'Download ZIP · ' + done.length;
  }

  el.shareBtn.hidden = true;
  try{
    var files = done.map(function(it){
      return new File([it.result.blob], it.result.name, {type: it.result.blob.type});
    });
    if (navigator.canShare && navigator.canShare({files:files})){
      el.shareBtn.hidden = false;
      el.shareBtn.onclick = function(){
        navigator.share({files:files, title:'Converted images'}).catch(function(){});
      };
    }
  }catch(e){}

  el.result.hidden = false;
}

/* ---------------- ZIP (store-only, no dependencies) ---------------- */
var CRC_TABLE = (function(){
  var t = new Uint32Array(256);
  for (var n = 0; n < 256; n++){
    var c = n;
    for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8){
  var c = 0xFFFFFFFF;
  for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function buildZip(entries){
  var enc = new TextEncoder();
  var now = new Date();
  var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  var dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  var parts = [], central = [], offset = 0;

  entries.forEach(function(e){
    var name = enc.encode(e.name), crc = crc32(e.data), size = e.data.length;

    var lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true);
    lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true);
    lh.setUint32(22, size, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, e.data);

    var ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true);
    ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true);
    ch.setUint32(24, size, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);

    offset += 30 + name.length + size;
  });

  var cdSize = 0;
  central.forEach(function(p){ cdSize += p.byteLength !== undefined ? p.byteLength : p.length; });

  var end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);

  return new Blob(parts.concat(central, [end.buffer]), {type:'application/zip'});
}

function downloadZip(){
  var done = state.items.filter(function(it){ return it.result; });
  if (!done.length) return Promise.resolve();

  var ready = state.zipUrl ? Promise.resolve() :
    Promise.all(done.map(function(it){
      return it.result.blob.arrayBuffer().then(function(b){
        return { name: it.result.name, data: new Uint8Array(b) };
      });
    })).then(function(entries){
      state.zipBlob = buildZip(entries);
      state.zipUrl = URL.createObjectURL(state.zipBlob);
    });

  return ready.then(function(){
    var a = document.createElement('a');
    a.href = state.zipUrl;
    a.download = 'converted-images.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('ZIP ready · ' + formatBytes(state.zipBlob.size));
  }).catch(function(e){
    console.error(e);
    toast('Could not build ZIP');
  });
}

/* ---------------- Convert ---------------- */
function uniqueName(base, ext, used){
  var name = base + '.' + ext, n = 2;
  while (used[name.toLowerCase()]){ name = base + ' (' + n++ + ').' + ext; }
  used[name.toLowerCase()] = true;
  return name;
}

function convertOne(item, mime, quality, maxDim, used){
  return new Promise(function(resolve, reject){
    var w = item.img.naturalWidth, h = item.img.naturalHeight;
    if (maxDim > 0 && Math.max(w, h) > maxDim){
      var s = maxDim / Math.max(w, h);
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
    }
    if (w * h > 268000000){ reject(new Error('large')); return; }

    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (mime === 'image/jpeg'){
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(item.img, 0, 0, w, h);

    canvas.toBlob(function(blob){
      canvas.width = canvas.height = 0;
      if (!blob){ reject(new Error('encode')); return; }
      var base = (item.file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
      resolve({
        blob: blob,
        url: URL.createObjectURL(blob),
        name: uniqueName(base, EXT[mime] || 'img', used),
        w: w, h: h
      });
    }, mime, quality);
  });
}

function nextTick(){ return new Promise(function(r){ setTimeout(r, 16); }); }

function doConvert(){
  if (!state.items.length || state.converting) return;
  var mime = state.format;
  if (!mime){ toast('No output format available'); return; }

  var quality = parseInt(el.quality.value, 10) / 100;
  var maxDim = parseInt(el.maxdim.value, 10) || 0;
  var total = state.items.length;

  invalidateResults();
  state.converting = true;
  el.convertBtn.disabled = true;

  var used = {}, ok = 0, failed = 0, tooBig = 0, index = 0;
  var labelBefore = el.convertLabel.textContent;

  var chain = state.items.slice().reduce(function(p, item){
    return p.then(function(){
      index++;
      el.convertLabel.textContent = total > 1 ? 'Converting ' + index + ' of ' + total + '…' : 'Converting…';
      item.busy = true;
      updateRow(item);
      return nextTick().then(function(){
        return convertOne(item, mime, quality, maxDim, used);
      }).then(function(res){
        item.result = res;
        ok++;
      }, function(e){
        if (e && e.message === 'large') tooBig++; else failed++;
      }).then(function(){
        item.busy = false;
        updateRow(item);
      });
    });
  }, Promise.resolve());

  return chain.then(function(){
    state.converting = false;
    el.convertBtn.disabled = false;
    el.convertLabel.textContent = labelBefore;
    refreshChrome();

    state.mode = ok ? 'compare' : state.mode;
    var cur = selected();
    if (cur) selectItem(cur.id);
    updateResultCard();

    if (!ok){ toast(tooBig ? 'Image is too large to process' : 'Conversion failed'); return; }
    var msg = 'Converted ' + (ok > 1 ? plural(ok, 'image') + ' ' : '') + 'to ' + (LABEL[mime] || mime);
    if (failed + tooBig) msg += ' · ' + (failed + tooBig) + ' failed';
    toast(msg);
    requestAnimationFrame(function(){
      el.result.scrollIntoView({behavior:'smooth', block:'nearest'});
    });
  });
}

/* ---------------- Events ---------------- */
el.fileInput.addEventListener('change', function(e){
  if (e.target.files && e.target.files.length) addFiles(e.target.files);
  e.target.value = '';
});

el.quality.addEventListener('input', function(){
  el.qualityVal.textContent = el.quality.value + '%';
  el.quality.style.setProperty('--p', el.quality.value + '%');
});
el.quality.addEventListener('change', invalidateResults);
el.maxdim.addEventListener('input', function(){ invalidateResults(); syncPresets(); });
el.presets.addEventListener('click', function(e){
  var b = e.target.closest('.chip');
  if (!b) return;
  var size = parseInt(b.dataset.size, 10) || 0;
  el.maxdim.value = size ? String(size) : '';
  invalidateResults();
  syncPresets();
});

el.viewSeg.addEventListener('click', function(e){
  var b = e.target.closest('.seg-btn');
  if (b) setMode(b.dataset.mode);
});

/* compare slider */
var cmpDrag = false;
el.cmpBox.addEventListener('pointerdown', function(e){
  cmpDrag = true;
  try{ el.cmpBox.setPointerCapture(e.pointerId); }catch(err){}
  setPos(posFromEvent(e));
});
el.cmpBox.addEventListener('pointermove', function(e){ if (cmpDrag) setPos(posFromEvent(e)); });
['pointerup','pointercancel','lostpointercapture'].forEach(function(ev){
  el.cmpBox.addEventListener(ev, function(){ cmpDrag = false; });
});
el.cmpHandle.addEventListener('keydown', function(e){
  var cur = parseFloat(el.cmpHandle.getAttribute('aria-valuenow')) || 50;
  var step = e.shiftKey ? 10 : 2;
  if (e.key === 'ArrowLeft'){ setPos(cur - step); e.preventDefault(); }
  else if (e.key === 'ArrowRight'){ setPos(cur + step); e.preventDefault(); }
  else if (e.key === 'Home'){ setPos(0); e.preventDefault(); }
  else if (e.key === 'End'){ setPos(100); e.preventDefault(); }
});

el.convertBtn.addEventListener('click', doConvert);
el.clearBtn.addEventListener('click', resetAll);
el.downloadBtn.addEventListener('click', function(e){
  var done = state.items.filter(function(it){ return it.result; });
  if (done.length > 1){ e.preventDefault(); downloadZip(); }
});

var dragDepth = 0;
['dragenter','dragover'].forEach(function(ev){
  document.addEventListener(ev, function(e){
    e.preventDefault();
    if (ev === 'dragenter') dragDepth++;
    el.dropzone.classList.add('drag');
  });
});
document.addEventListener('dragleave', function(e){
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) el.dropzone.classList.remove('drag');
});
document.addEventListener('drop', function(e){
  e.preventDefault();
  dragDepth = 0;
  el.dropzone.classList.remove('drag');
  var fl = e.dataTransfer && e.dataTransfer.files;
  if (fl && fl.length) addFiles(fl);
});

document.addEventListener('paste', function(e){
  var items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  var files = [];
  for (var i = 0; i < items.length; i++){
    if (items[i].type && items[i].type.indexOf('image/') === 0){
      var f = items[i].getAsFile();
      if (f) files.push(f);
    }
  }
  if (files.length) addFiles(files);
});

document.addEventListener('dblclick', function(e){
  if (e.target.closest('button, .btn, label, .item')) e.preventDefault();
}, {passive:false});

if (window.ResizeObserver){
  var ro = new ResizeObserver(function(){ moveThumb(); });
  ro.observe(el.formatSeg);
  ro.observe(el.viewSeg);
} else {
  window.addEventListener('resize', moveThumb);
}

/* init */
el.quality.style.setProperty('--p', el.quality.value + '%');
syncPresets();
refreshChrome();
detectFormats();
})();
