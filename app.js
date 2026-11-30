(() => {
  const cfg=window.APP_CONFIG||{}; const $=id=>document.getElementById(id);
  const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(Number(n||0));
  const numTR=(n,d=2)=>new Intl.NumberFormat('tr-TR',{minimumFractionDigits:0,maximumFractionDigits:d}).format(Number(n||0));
  const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
  const dateTR=s=>new Date(`${s}T12:00:00`).toLocaleDateString('tr-TR');
  const monthLabelTR=ym=>{
    if(!ym||ym==='all') return 'Tüm Aylar';
    const [y,m]=ym.split('-').map(Number);
    return new Date(y,(m||1)-1,15).toLocaleDateString('tr-TR',{month:'long',year:'numeric'});
  };
  const getWeekBounds=(refDateStr=today())=>{
    const [y,m,day]=refDateStr.split('-').map(Number);
    const base=new Date(y,(m||1)-1,day||1,12,0,0);
    const diff=(base.getDay()+6)%7;
    const start=new Date(base);
    start.setDate(base.getDate()-diff);
    const end=new Date(start);
    end.setDate(start.getDate()+6);
    const fmt=dt=>`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
    return {start:fmt(start),end:fmt(end)};
  };
  const client=window.supabase?.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
  let user=null,types=[],tariffs=[],earnings=[],monthlyGoal=localStorage.getItem('monthly_goal')||5000;
  let selectedHistoryRange='month';
  let selectedHistoryMonth=today().slice(0,7);
  let selectedHistoryTypeIds=[];
  const say=(id,msg)=>{const el=$(id);if(el)el.textContent=msg;};
  const show=(id,on)=>{const el=$(id);if(el)el.classList.toggle('hidden',!on);};
  if(!client){say('authMsg','Bağlantı ayarları yüklenemedi.');return;}
  $('loginBtn').onclick=async()=>{
    try {
      say('authMsg','Giriş yapılıyor…');
      const email = $('email').value.trim();
      const password = $('password').value;
      if(!email || !password) { say('authMsg', 'E-posta ve şifre boş olamaz.'); return; }
      const { error } = await client.auth.signInWithPassword({ email, password });
      if(error) say('authMsg', 'Hata: ' + error.message);
    } catch(err) { say('authMsg', 'Bağlantı hatası: ' + err.message); }
  };
  $('signupBtn').onclick=async()=>{say('authMsg','Hesap oluşturuluyor…');const {data,error}=await client.auth.signUp({email:$('email').value.trim(),password:$('password').value,options:{emailRedirectTo:location.origin+location.pathname}});say('authMsg',error?.message||(data.session?'Hesap oluşturuldu.':'E-posta doğrulama bağlantısı gönderildi. Gelen kutunu kontrol et.'));};
  $('logoutBtn').onclick=()=>client.auth.signOut();
  client.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;show('authView',!user);show('appView',!!user);show('logoutBtn',!!user);if(user)loadAll();});
  function setTab(name){document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));document.querySelectorAll('.tabpage').forEach(p=>p.classList.add('hidden'));$(name+'Tab').classList.remove('hidden');}
  document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
  async function loadAll(){
    const [a,b,c]=await Promise.all([client.from('work_types').select('*').order('name'),client.from('tariffs').select('*').order('effective_from',{ascending:false}),client.from('earnings').select('*').order('work_date',{ascending:false}).order('created_at',{ascending:false})]);
    const err=a.error||b.error||c.error;if(err){alert('Veriler alınamadı: '+err.message);return;}types=a.data||[];tariffs=b.data||[];earnings=c.data||[];render();
  }
  function currentTariff(typeId,forDate=today()){return tariffs.filter(t=>t.work_type_id===typeId&&t.effective_from<=forDate).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0]||null;}
  function render(){
    const opts='<option value="">İş türü seç</option>'+types.map(t=>`<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');$('entryType').innerHTML=opts;$('tariffType').innerHTML=opts;
    $('workDate').value=today();$('tariffDate').value=today();
    populateHistoryMonths();
    renderHistoryTypeFilters();
    renderStats();renderTypes();renderHistory();calc();renderTariffManagement();renderGoals();
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  $('entryType').onchange=calc;$('quantity').oninput=calc;$('workDate').onchange=calc;
  function calc(){const t=currentTariff($('entryType').value,$('workDate').value||today());const q=Number($('quantity').value||0);if(!t){$('calculated').textContent=money(0);$('rateInfo').textContent='Bu tarih için tarife bulunamadı.';return;}const unit=Number(t.package_price)/Number(t.package_quantity);$('calculated').textContent=money(q*unit);$('rateInfo').textContent=`${t.package_quantity} adet = ${money(t.package_price)} · Birim ${money(unit)}`;}
  
  $('entryForm').onsubmit=async e=>{e.preventDefault();const typeId=$('entryType').value,date=$('workDate').value,q=Number($('quantity').value),t=currentTariff(typeId,date);if(!t){say('entryMsg','Seçilen iş türü ve tarih için tarife yok. Önce tarife ekle.');return;}const unit=Number(t.package_price)/Number(t.package_quantity);const {error}=await client.from('earnings').insert({user_id:user.id,work_type_id:typeId,tariff_id:t.id,quantity:q,unit_rate:unit,total_amount:Number((q*unit).toFixed(2)),work_date:date,note:$('entryNote').value.trim()||null});if(error){say('entryMsg',error.message);return;}say('entryMsg','Kayıt eklendi.');$('quantity').value=1;$('entryNote').value='';await loadAll();};
  $('typeForm').onsubmit=async e=>{e.preventDefault();const name=$('typeName').value.trim();const {error}=await client.from('work_types').insert({user_id:user.id,name});say('typeMsg',error?.message||'İş türü eklendi.');if(!error){$('typeName').value='';await loadAll();}};
  $('tariffForm').onsubmit=async e=>{e.preventDefault();const typeId=$('tariffType').value;const {error}=await client.from('tariffs').insert({user_id:user.id,work_type_id:typeId,package_quantity:Number($('packageQty').value),package_price:Number($('packagePrice').value),effective_from:$('tariffDate').value});say('tariffMsg',error?.message||'Tarife kaydedildi. Eski kayıtların tutarı değişmedi.');if(!error){$('packageQty').value='';$('packagePrice').value='';await loadAll();}};

  function sum(list){return list.reduce((s,x)=>s+Number(x.total_amount),0)}
  function sumQty(list){return list.reduce((s,x)=>s+Number(x.quantity||0),0)}
  
  function renderStats(){
    const d=today(),now=new Date();const monday=new Date(now);monday.setDate(now.getDate()-(now.getDay()+6)%7);const weekStart=`${monday.getFullYear()}-${String(monday.getMonth()+1).padStart(2,'0')}-${String(monday.getDate()).padStart(2,'0')}`;const month=d.slice(0,7);
    const monthTotalVal = sum(earnings.filter(x=>x.work_date.startsWith(month)));
    
    $('todayTotal').textContent=money(sum(earnings.filter(x=>x.work_date===d)));
    $('weekTotal').textContent=money(sum(earnings.filter(x=>x.work_date>=weekStart&&x.work_date<=d)));
    $('monthTotal').textContent=money(monthTotalVal);
    $('allTotal').textContent=money(sum(earnings));

    renderReport();
  }
  
  function renderGoals(){
    const goalNum = Number(monthlyGoal);
    const d = today(), month = d.slice(0, 7);
    
    const now = new Date();
    const year = now.getFullYear();
    const monthIndex = now.getMonth();
    const totalDaysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const currentDay = now.getDate();
    const remainingDays = Math.max(1, totalDaysInMonth - currentDay + 1);

    const monthTotalVal = sum(earnings.filter(x => x.work_date.startsWith(month)));
    const percentage = goalNum > 0 ? Math.min(100, Math.round((monthTotalVal / goalNum) * 100)) : 0;
    
    const remainingMoney = Math.max(0, goalNum - monthTotalVal);
    const dailyMoneyNeeded = remainingMoney / remainingDays;

    $('monthlyGoalText').textContent = `${money(monthTotalVal)} / ${money(goalNum)}`;
    $('goalPercentage').textContent = `%${percentage} Tamamlandı`;
    $('goalProgressBar').style.width = `${percentage}%`;

    const monday = new Date(now);
    monday.setDate(now.getDate() - (now.getDay() + 6) % 7);
    const weekStart = `${monday.getFullYear()}-${String(monday.getMonth()+1).padStart(2,'0')}-${String(monday.getDate()).padStart(2,'0')}`;

    const rows = types.map(t => {
      const tar = currentTariff(t.id);
      if(!tar || Number(tar.package_quantity) <= 0 || Number(tar.package_price) <= 0){
        return `<div class="item"><div><strong>${escapeHtml(t.name)}</strong><small>Aktif tarife bulunamadı</small></div><span class="amount">—</span></div>`;
      }
      const unitPrice = Number(tar.package_price) / Number(tar.package_quantity);
      if(unitPrice <= 0) return '';

      const totalUnitsNeededMonthly = goalNum / unitPrice;
      const weeklyUnitsNeeded = totalUnitsNeededMonthly / 4.29; 

      const producedMonth = sumQty(earnings.filter(x => x.work_type_id === t.id && x.work_date.startsWith(month)));
      const producedWeek = sumQty(earnings.filter(x => x.work_type_id === t.id && x.work_date >= weekStart && x.work_date <= d));
      const producedDay = sumQty(earnings.filter(x => x.work_type_id === t.id && x.work_date === d));

      const remainingMonth = Math.max(0, totalUnitsNeededMonthly - producedMonth);
      const remainingWeek = Math.max(0, weeklyUnitsNeeded - producedWeek);
      const remainingDay = remainingMonth / remainingDays;

      return `<div class="item" style="flex-direction:column; align-items:flex-start; gap:6px;">
        <div style="width:100%; display:flex; justify-content:space-between; align-items:center;">
          <strong>${escapeHtml(t.name)}</strong>
          <span class="amount" style="font-size:0.95rem;">Birim: ${money(unitPrice)}</span>
        </div>
        <div style="color:var(--muted); font-size:0.85rem; display:flex; flex-direction:column; gap:3px; width:100%; margin-top:2px;">
          <div>📅 <strong>Ayda kalan:</strong> ${remainingMonth.toFixed(1)} adet <span style="font-size:0.75rem; opacity:0.7;">(Yapılan: ${producedMonth.toFixed(1)})</span></div>
          <div>📆 <strong>Haftada kalan:</strong> ${remainingWeek.toFixed(1)} adet <span style="font-size:0.75rem; opacity:0.7;">(Yapılan: ${producedWeek.toFixed(1)})</span></div>
          <div>☀️ <strong>Günde yapman gereken:</strong> ${remainingDay.toFixed(1)} adet <span style="font-size:0.75rem; opacity:0.7;">(Bugün yapılan: ${producedDay})</span></div>
        </div>
      </div>`;
    }).join('');

    const summaryCard = `
      <div class="item" style="background: rgba(74, 222, 128, 0.05); border: 1px solid rgba(74, 222, 128, 0.2); flex-direction:column; align-items:flex-start; gap:6px; margin-bottom: 12px;">
        <div style="width:100%; display:flex; justify-content:space-between; align-items:center;">
          <strong>🎯 Genel Para Hedefi Öngörüsü</strong>
          <span class="amount" style="color: var(--success, #4ade80); font-size:1rem;">Kalan: ${money(remainingMoney)}</span>
        </div>
        <div style="color:var(--muted); font-size:0.85rem; display:flex; flex-direction:column; gap:3px; width:100%;">
          <div>⏳ <strong>Ayın bitmesine kalan gün:</strong> ${remainingDays} gün</div>
          <div>💡 <strong>Hedefe ulaşmak için günlük kazanman gereken:</strong> <strong style="color:var(--text);">${money(dailyMoneyNeeded)} / gün</strong></div>
        </div>
      </div>
    `;

    $('goalBreakdownRows').innerHTML = summaryCard + (rows || '<p class="muted">Henüz iş türü veya tarife eklenmemiş.</p>');
  }

  $('reportPeriod').onchange=renderReport;
  function renderReport(){const mode=$('reportPeriod').value,d=today(),year=d.slice(0,4),month=d.slice(0,7);let list=earnings.filter(x=>mode==='all'||(mode==='day'&&x.work_date===d)||(mode==='month'&&x.work_date.startsWith(month))||(mode==='year'&&x.work_date.startsWith(year)));if(mode==='week'){const n=new Date();n.setDate(n.getDate()-(n.getDay()+6)%7);const start=`${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`;list=earnings.filter(x=>x.work_date>=start&&x.work_date<=d);} $('reportTotal').textContent=money(sum(list));$('reportLabel').textContent=({day:'Bugünün toplamı',week:'Bu haftanın toplamı',month:'Bu ayın toplamı',year:'Bu yılın toplamı',all:'Tüm zamanlar'})[mode];const groups={};list.forEach(x=>{const k=mode==='day'||mode==='week'?x.work_date:x.work_date.slice(0,7);groups[k]=(groups[k]||0)+Number(x.total_amount)});$('reportRows').innerHTML=Object.entries(groups).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,12).map(([k,v])=>`<div class="item"><div><strong>${escapeHtml(k)}</strong><small>${mode==='day'||mode==='week'?'Günlük toplam':'Dönem toplamı'}</small></div><span class="amount">${money(v)}</span></div>`).join('')||'<p class="muted">Bu dönemde henüz kayıt yok.</p>';}
  
  function renderTypes(){
    const rows=types.map(t=>{
      const tar=currentTariff(t.id);
      const history=tariffs.filter(x=>x.work_type_id===t.id).length;
      return `<div class="item">
        <div>
          <strong>${escapeHtml(t.name)}</strong>
          <small>${tar?`${tar.package_quantity} adet = ${money(tar.package_price)} · ${history} tarife kaydı`:'Henüz tarife yok'}</small>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="amount">${tar?money(Number(tar.package_price)/Number(tar.package_quantity))+'/adet':'—'}</span>
          <button class="ghost small" style="color:#ff7777;" onclick="window.deleteWorkType('${t.id}')">Sil</button>
        </div>
      </div>`
    });
    $('typeRows').innerHTML=rows.join('')||'<p class="muted">Henüz iş türü eklemedin.</p>';
  }

  window.deleteWorkType = async (id) => {
    if(!confirm('Bu iş türünü silmek istiyor musunuz? Bu türe ait tüm tarifeler ve geçmiş kayıtlar da silinecektir!')) return;
    await client.from('tariffs').delete().eq('work_type_id', id);
    await client.from('earnings').delete().eq('work_type_id', id);
    const {error} = await client.from('work_types').delete().eq('id', id);
    if(error) alert(error.message);
    else await loadAll();
  };

  function renderTariffManagement(){
    const rows = tariffs.map(t=>{
      const type = types.find(z=>z.id===t.work_type_id);
      return `<div class="item">
        <div>
          <strong>${escapeHtml(type?.name || 'Silinmiş İş Türü')} · ${t.package_quantity} adet / ${money(t.package_price)}</strong>
          <small>Geçerlilik: ${dateTR(t.effective_from)}</small>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="secondary small" onclick="window.editTariff('${t.id}')">Düzenle</button>
          <button class="ghost small" style="color:#ff7777;" onclick="window.deleteTariff('${t.id}')">Sil</button>
        </div>
      </div>`;
    }).join('');
    $('tariffManagementRows').innerHTML = rows || '<p class="muted">Kayıtlı tarife bulunmuyor.</p>';
  }

  function getHistoryPeriodLabel(){
    const d = today();
    if(selectedHistoryRange === 'day') return `Günlük (${dateTR(d)})`;
    if(selectedHistoryRange === 'week'){
      const b = getWeekBounds(d);
      return `Haftalık (${dateTR(b.start)} - ${dateTR(b.end)})`;
    }
    if(selectedHistoryRange === 'all') return 'Tüm Kayıtlar';
    return monthLabelTR(selectedHistoryMonth);
  }

  function matchesHistoryDate(workDate){
    const d = today();
    if(selectedHistoryRange === 'day') return workDate === d;
    if(selectedHistoryRange === 'week'){
      const b = getWeekBounds(d);
      return workDate >= b.start && workDate <= b.end;
    }
    if(selectedHistoryRange === 'all') return true;
    return selectedHistoryMonth === 'all' || (workDate || '').startsWith(selectedHistoryMonth);
  }

  function populateHistoryMonths(){
    const modeSel = $('historyRangeMode');
    if(modeSel){
      modeSel.value = selectedHistoryRange;
      modeSel.onchange = () => {
        selectedHistoryRange = modeSel.value;
        const mSel = $('historyMonthFilter');
        if(mSel) mSel.disabled = selectedHistoryRange !== 'month';
        renderHistory();
      };
    }

    const sel = $('historyMonthFilter');
    if(!sel) return;
    const monthsSet = new Set(earnings.map(x => (x.work_date || '').slice(0,7)).filter(Boolean));
    monthsSet.add(today().slice(0,7));
    const sortedMonths = Array.from(monthsSet).sort((a,b) => b.localeCompare(a));

    if(selectedHistoryMonth !== 'all' && !sortedMonths.includes(selectedHistoryMonth)){
      selectedHistoryMonth = 'all';
    }

    sel.innerHTML = `<option value="all">Tüm Aylar</option>` + sortedMonths.map(ym =>
      `<option value="${ym}">${escapeHtml(monthLabelTR(ym))}</option>`
    ).join('');
    sel.value = selectedHistoryMonth;
    sel.disabled = selectedHistoryRange !== 'month';
    sel.onchange = () => {
      selectedHistoryMonth = sel.value;
      renderHistory();
    };

    const exportBtn = $('exportHistoryExcelBtn');
    if(exportBtn) exportBtn.onclick = exportFilteredHistoryToExcel;
  }

  function renderHistoryTypeFilters(){
    const wrap = $('historyTypeFilters');
    if(!wrap) return;
    const validIds = new Set(types.map(t => String(t.id)));
    selectedHistoryTypeIds = selectedHistoryTypeIds.filter(id => validIds.has(String(id)));

    if(!types.length){
      wrap.innerHTML = '';
      return;
    }

    wrap.innerHTML = types.map(t => {
      const idStr = String(t.id);
      const isSelected = selectedHistoryTypeIds.includes(idStr);
      return `<button type="button" class="secondary small ${isSelected ? 'active' : ''}" data-htype="${escapeHtml(idStr)}" style="${isSelected ? 'outline:2px solid var(--accent, #4ade80);' : 'opacity:0.8;'}">${escapeHtml(t.name)}</button>`;
    }).join('');

    wrap.querySelectorAll('button[data-htype]').forEach(btn => {
      btn.onclick = () => {
        const idStr = String(btn.dataset.htype);
        if(selectedHistoryTypeIds.includes(idStr)){
          selectedHistoryTypeIds = selectedHistoryTypeIds.filter(x => x !== idStr);
        } else {
          selectedHistoryTypeIds.push(idStr);
        }
        renderHistoryTypeFilters();
        renderHistory();
      };
    });
  }

  function getFilteredHistory(){
    const query = ($('historySearch').value||'').toLowerCase().trim();
    return earnings.filter(x=>{
      if(!matchesHistoryDate(x.work_date)) return false;
      if(selectedHistoryTypeIds.length > 0 && !selectedHistoryTypeIds.includes(String(x.work_type_id))) return false;
      if(!query) return true;
      const t = types.find(z=>z.id===x.work_type_id);
      const name = (t?.name||'').toLowerCase();
      const note = (x.note||'').toLowerCase();
      const date = x.work_date;
      return name.includes(query) || note.includes(query) || date.includes(query);
    });
  }

  function renderHistorySummary(filtered){
    const box = $('historySummary');
    if(!box) return;

    const totalQty = sumQty(filtered);
    const totalMoney = sum(filtered);

    const byTypeMap = new Map();
    filtered.forEach(x => {
      const key = String(x.work_type_id || 'deleted');
      const t = types.find(z => String(z.id) === key);
      const label = t?.name || 'Silinmiş iş türü';
      if(!byTypeMap.has(key)){
        byTypeMap.set(key, { name: label, qty: 0, amount: 0 });
      }
      const entry = byTypeMap.get(key);
      entry.qty += Number(x.quantity || 0);
      entry.amount += Number(x.total_amount || 0);
    });

    const breakdownHtml = Array.from(byTypeMap.values())
      .sort((a,b) => b.amount - a.amount)
      .map(item => `<div style="display:flex; justify-content:space-between; align-items:center; font-size:0.85rem; padding:4px 0; border-top:1px solid rgba(255,255,255,0.06);">
        <span><strong>${escapeHtml(item.name)}</strong> · ${numTR(item.qty,2)} adet</span>
        <span class="amount" style="font-size:0.85rem;">${money(item.amount)}</span>
      </div>`).join('');

    box.innerHTML = `<div class="item" style="flex-direction:column; align-items:stretch; gap:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
        <div>
          <strong>${escapeHtml(getHistoryPeriodLabel())} Özeti</strong>
          <small style="display:block;">Toplam Adet: <strong>${numTR(totalQty,2)}</strong></small>
        </div>
        <span class="amount">${money(totalMoney)}</span>
      </div>
      ${breakdownHtml || '<small class="muted">Seçili filtreye uygun kayıt yok.</small>'}
    </div>`;
  }

  function exportFilteredHistoryToExcel(){
    const filtered = getFilteredHistory();
    if(!filtered.length){
      alert('Seçili filtreye uygun dışa aktarılacak kayıt bulunamadı.');
      return;
    }

    const totalQty = sumQty(filtered);
    const totalMoney = sum(filtered);
    const selectedTypeNames = selectedHistoryTypeIds.length
      ? types.filter(t => selectedHistoryTypeIds.includes(String(t.id))).map(t => t.name).join(', ')
      : 'Tüm İş Türleri';

    const byTypeMap = new Map();
    filtered.forEach(x => {
      const key = String(x.work_type_id || 'deleted');
      const t = types.find(z => String(z.id) === key);
      const label = t?.name || 'Silinmiş iş türü';
      if(!byTypeMap.has(key)){
        byTypeMap.set(key, { name: label, qty: 0, amount: 0 });
      }
      const entry = byTypeMap.get(key);
      entry.qty += Number(x.quantity || 0);
      entry.amount += Number(x.total_amount || 0);
    });

    const subtotalRows = Array.from(byTypeMap.values())
      .sort((a,b) => b.amount - a.amount)
      .map(item => `<tr class="subtotal-row">
        <td colspan="2">ARA TOPLAM · ${escapeHtml(item.name)}</td>
        <td style="text-align:right;">${numTR(item.qty, 2)}</td>
        <td></td>
        <td style="text-align:right;">${numTR(item.amount, 2)} ₺</td>
        <td></td>
      </tr>`).join('');

    const bodyRows = filtered.map(x => {
      const t = types.find(z => String(z.id) === String(x.work_type_id));
      const typeName = t?.name || 'Silinmiş iş türü';
      const qty = Number(x.quantity || 0);
      const unitRate = Number(x.unit_rate || 0);
      const totalAmt = Number(x.total_amount || 0);
      const note = x.note || '-';
      return `<tr>
        <td>${escapeHtml(dateTR(x.work_date))}</td>
        <td>${escapeHtml(typeName)}</td>
        <td style="text-align:right;">${numTR(qty, 2)}</td>
        <td style="text-align:right;">${numTR(unitRate, 2)} ₺</td>
        <td style="text-align:right;">${numTR(totalAmt, 2)} ₺</td>
        <td>${escapeHtml(note)}</td>
      </tr>`;
    }).join('');

    const xlsHtml = `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <style>
    table { border-collapse: collapse; width: 100%; font-family: Arial, sans-serif; font-size: 11pt; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
    th { background-color: #1e293b; color: #ffffff; font-weight: bold; text-align: left; }
    .meta { margin-bottom: 10px; font-weight: bold; }
    .subtotal-row td { background-color: #e2e8f0; font-weight: bold; }
    .total-row td { background-color: #cbd5e1; font-weight: bold; }
  </style>
</head>
<body>
  <div class="meta">Dönem: ${escapeHtml(getHistoryPeriodLabel())} | İş Filtresi: ${escapeHtml(selectedTypeNames)}</div>
  <table>
    <thead>
      <tr>
        <th>Tarih</th>
        <th>İş Türü</th>
        <th>Adet</th>
        <th>Birim Fiyat</th>
        <th>Toplam Kazanç</th>
        <th>Not</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
      ${subtotalRows}
      <tr class="total-row">
        <td colspan="2">GENEL TOPLAM</td>
        <td style="text-align:right;">${numTR(totalQty, 2)}</td>
        <td></td>
        <td style="text-align:right;">${numTR(totalMoney, 2)} ₺</td>
        <td></td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

    const blob = new Blob(['\ufeff' + xlsHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kazanc-gecmisi-${selectedHistoryRange}-${today()}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function renderHistory(){
    const filtered = getFilteredHistory();
    renderHistorySummary(filtered);

    $('historyRows').innerHTML = filtered.map(x=>{
      const t = types.find(z=>z.id===x.work_type_id);
      return `<div class="item">
        <div>
          <strong>${escapeHtml(t?.name||'Silinmiş iş türü')} · ${x.quantity} adet</strong>
          <small>${dateTR(x.work_date)}${x.note?' · '+escapeHtml(x.note):''} · ${money(x.unit_rate)}/adet</small>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="amount">${money(x.total_amount)}</span>
          <button class="secondary small" onclick="window.editEntry('${x.id}')">Düzenle</button>
          <button class="ghost small" style="color:#ff7777;" onclick="window.deleteEntry('${x.id}')">Sil</button>
        </div>
      </div>`;
    }).join('')||'<p class="muted">Eşleşen kayıt bulunamadı.</p>';
  }

  $('historySearch').oninput = renderHistory;

  $('editGoalBtn').onclick = () => {
    const val = prompt('Aylık kazanç hedefinizi girin (TL):', monthlyGoal);
    if(val !== null && !isNaN(val) && Number(val) > 0){
      monthlyGoal = Number(val);
      localStorage.setItem('monthly_goal', monthlyGoal);
      renderGoals();
    }
  };

  window.deleteEntry = async (id) => {
    if(!confirm('Bu kaydı silmek istediğinizden emin misiniz?')) return;
    const {error} = await client.from('earnings').delete().eq('id', id);
    if(error) alert(error.message);
    else await loadAll();
  };

  window.editEntry = (id) => {
    const item = earnings.find(x=>x.id===id);
    if(!item) return;
    $('editEntryId').value = item.id;
    $('editQuantity').value = item.quantity;
    $('editWorkDate').value = item.work_date;
    $('editNote').value = item.note || '';
    show('editModal', true);
  };

  $('closeEditModal').onclick = () => show('editModal', false);

  $('editEntryForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = $('editEntryId').value;
    const item = earnings.find(x=>x.id===id);
    const q = Number($('editQuantity').value);
    const date = $('editWorkDate').value;
    const t = currentTariff(item.work_type_id, date);
    
    if(!t){alert('Seçilen tarih için geçerli bir tarife bulunamadı.');return;}
    const unit = Number(t.package_price)/Number(t.package_quantity);
    
    const {error} = await client.from('earnings').update({
      quantity: q,
      tariff_id: t.id,
      unit_rate: unit,
      total_amount: Number((q*unit).toFixed(2)),
      work_date: date,
      note: $('editNote').value.trim()||null
    }).eq('id', id);

    if(error) alert(error.message);
    else {
      show('editModal', false);
      await loadAll();
    }
  };

  window.deleteTariff = async (id) => {
    if(!confirm('Bu tarifeyi silmek istiyor musunuz?')) return;
    const {error} = await client.from('tariffs').delete().eq('id', id);
    if(error) alert(error.message);
    else await loadAll();
  };

  window.editTariff = (id) => {
    const t = tariffs.find(x=>x.id===id);
    if(!t) return;
    $('editTariffId').value = t.id;
    $('editPackageQty').value = t.package_quantity;
    $('editPackagePrice').value = t.package_price;
    $('editTariffDate').value = t.effective_from;
    show('editTariffModal', true);
  };

  $('closeTariffModal').onclick = () => show('editTariffModal', false);

  $('editTariffForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = $('editTariffId').value;
    const {error} = await client.from('tariffs').update({
      package_quantity: Number($('editPackageQty').value),
      package_price: Number($('editPackagePrice').value),
      effective_from: $('editTariffDate').value
    }).eq('id', id);

    if(error) alert(error.message);
    else {
      show('editTariffModal', false);
      await loadAll();
    }
  };

  $('refreshBtn').onclick=loadAll;
  client.auth.getSession().then(({data})=>{if(data.session){user=data.session.user;show('authView',false);show('appView',true);show('logoutBtn',true);loadAll();}});
})();
