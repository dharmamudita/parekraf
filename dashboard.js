const el = id => document.getElementById(id);
function showDashboard({rows: records, rules, sourceCount}) {
  const rows = records.map(([provinsi,wilayah,periode,industri,modal,rupiah]) =>
    ({provinsi,wilayah,periode,industri,modal,rupiah})).sort((a,b) => b.rupiah-a.rupiah);
  const unique = key => [...new Set(rows.map(row => row[key]))].sort();
  const periods = unique('periode');

  const roman = ['', 'I', 'II', 'III', 'IV'];
  const quarterLabel = period => 'TW ' + roman[Number(period.at(-1))] + ' ' + period.slice(0,4);
  el('data-period').textContent = 'BKPM · Sektor sekunder · ' + quarterLabel(periods[0]) + '–' + quarterLabel(periods.at(-1));
  const years = new Map();
  for (const period of periods) {
    const year = period.slice(0,4);
    if (!years.has(year)) years.set(year,[]);
    years.get(year).push(roman[Number(period.at(-1))]);
  }
  for (const [year,quarters] of years) {
    const range = quarters.length === 1 ? quarters[0] : quarters[0] + '–' + quarters.at(-1);
    el('year').add(new Option(quarters.length === 4 ? year : year + ' · ' + range,year));
  }
  const fmt = (n, digits = 2) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });
  const money = n => n >= 1e12 ? 'Rp ' + fmt(n / 1e12, 3) + ' T'
    : n >= 1e9 ? 'Rp ' + fmt(n / 1e9) + ' M' : 'Rp ' + fmt(n);
  const sum = list => list.reduce((acc, row) => acc + row.rupiah, 0);
  const short = name => name.replace(/^Kabupaten |^Industri /, '');
  let filtered = [];
  let page = 1;

  const provinces = unique('provinsi');
  const provinceFilter = el('province');
  const districtFilter = el('region');
  provinces.forEach(name => provinceFilter.add(new Option(name)));
  unique('industri').forEach(name => el('sector').add(new Option(name)));
  roman.slice(1).forEach((label, i) => el('quarter').add(new Option('TW ' + label, i+1)));

  function updateDistricts() {
    const previous = districtFilter.value;
    districtFilter.length = 1;
    const province = provinceFilter.value;
    districtFilter.disabled = !province;
    if (!province) return;
    [...new Set(rows.filter(row => row.provinsi === province).map(row => row.wilayah))]
      .sort((a,b) => a.localeCompare(b,'id')).forEach(name => districtFilter.add(new Option(name)));
    if ([...districtFilter.options].some(option => option.value === previous)) districtFilter.value = previous;
  }

  el('province-metrics').innerHTML = [
    [money(sum(rows)), 'Realisasi sektor sekunder'],
    [provinces.length, 'Provinsi tercatat'],
    [periods.length, 'Triwulan pelaporan']
  ].map(([value,label]) => `<div><b>${value}</b><span>${label}</span></div>`).join('');
  el('data-scope').textContent = fmt(sourceCount) + ' catatan sumber sektor sekunder';
  const forecast = setupForecast({rows,provinces,periods,money,fmt});
  setupMap({rows, provinces, money, fmt, short, showData(province,district) {
    provinceFilter.value = province;
    updateDistricts();
    if (district && ![...districtFilter.options].some(option => option.value === district)) {
      districtFilter.add(new Option(district + ' (belum tercatat)',district));
    }
    districtFilter.value = district;
    render();
  }, showOpportunities(province) {
    el('rule-province').value = province || 'Indonesia';
    showIndustries();
  }, showForecast:forecast});
  updateDistricts();

  const chartModes = {total:'Total',local:'PMDN',foreign:'PMA'};
  const modeButtons = document.querySelectorAll('.chart-modes button');
  let seriesKey = 'total';
  let selectedPeriod;
  let quarterSeries = [];

  function trend(list, range) {
    const byPeriod = new Map(range.map(key => [key,{key,total:null,local:null,foreign:null}]));
    for (const row of list) {
      const period = byPeriod.get(row.periode);
      const capital = row.modal === 'PMDN' ? 'local' : 'foreign';
      period[capital] = (period[capital] ?? 0)+row.rupiah;
      period.total = (period.total ?? 0)+row.rupiah;
    }
    quarterSeries = [...byPeriod.values()];
    drawChart();
  }

  function drawChart() {
    const values = quarterSeries.map(period => period[seriesKey]);
    const peak = Math.max(1,...values);
    const power = 10**Math.floor(Math.log10(peak/4));
    const step = [1,2,2.5,5,10].map(factor => factor*power).find(value => value>=peak/4);
    const ticks = Math.ceil(peak/step);
    const ceiling = ticks*step;
    const [unit,unitLabel] = ceiling >= 1e12 ? [1e12,'Rp triliun'] : ceiling >= 1e9 ?
      [1e9,'Rp miliar'] : ceiling >= 1e6 ? [1e6,'Rp juta'] : [1,'Rp'];
    const chart = el('chart');
    const count = quarterSeries.length;
    chart.style.setProperty('--quarter-count',count);
    chart.replaceChildren();
    const axis = document.createElement('div');
    axis.className = 'chart-axis';
    axis.setAttribute('aria-hidden','true');
    const unitTitle = document.createElement('span');
    unitTitle.className = 'chart-unit';
    unitTitle.textContent = unitLabel;
    axis.append(unitTitle);
    for (let i=0;i<=ticks;i++) {
      const label = document.createElement('span');
      label.style.top = (100-i/ticks*100)+'%';
      label.textContent = fmt(i*step/unit);
      axis.append(label);
    }
    const plot = document.createElement('div');
    plot.className = 'chart-plot';
    plot.style.backgroundSize = '100% '+(100/ticks)+'%';
    chart.append(axis,plot);

    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const width = count*100;
    svg.setAttribute('viewBox','0 0 '+width+' 100');
    svg.setAttribute('preserveAspectRatio','none');
    svg.setAttribute('aria-hidden','true');
    const points = values.map((value,index) => value === null ? null : [index*100+50,100-100*value/ceiling]);
    let previous;
    let line = '';
    const areas = [];
    for (const point of [...points,null]) {
      if (point) {
        line += (previous ? ' L ' : ' M ') + point.join(' ');
        if (previous) areas[areas.length-1].push(point);
        else areas.push([point]);
      }
      previous = point;
    }
    for (const area of areas) {
      const fill = document.createElementNS(svg.namespaceURI,'path');
      fill.setAttribute('class','chart-area');
      fill.setAttribute('d','M '+area[0][0]+' 100 L '+area.map(point => point.join(' ')).join(' L ')+' L '+area.at(-1)[0]+' 100 Z');
      svg.append(fill);
    }
    const path = document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('class','chart-line');
    path.setAttribute('d',line);
    svg.append(path);
    plot.append(svg);

    const activeIndex = quarterSeries.findIndex(period => period.key === selectedPeriod);
    const latest = values.findLastIndex(value => value !== null);
    quarterSeries.forEach((period,index) => {
      const quarter = roman[period.key.at(-1)];
      const year = period.key.slice(0,4);
      const title = 'TW '+quarter+' '+year;
      const value = values[index];
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label',title+' '+chartModes[seriesKey]+' '+(value === null ? 'Tanpa catatan' : money(value)));
      button.setAttribute('aria-pressed','false');
      if (points[index]) {
        const dot = document.createElement('span');
        dot.className = 'chart-point';
        dot.style.top = points[index][1]+'%';
        button.append(dot);
      }
      const label = document.createElement('span');
      label.className = 'chart-quarter';
      label.innerHTML = quarter+'<br>'+year;
      button.append(label);
      function showPeriod() {
        selectedPeriod = period.key;
        plot.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
        button.setAttribute('aria-pressed','true');
        const hint = el('hint');
        const date = document.createElement('strong');
        date.textContent = title;
        const figures = Object.entries(chartModes).map(([key,name]) => {
          const figure = document.createElement('span');
          figure.classList.toggle('chart-current',key === seriesKey);
          figure.textContent = name+' '+(period[key] === null ? '?' : money(period[key]));
          return figure;
        });
        hint.replaceChildren(date,...figures);
      }
      button.onfocus = button.onpointerenter = button.onclick = showPeriod;
      plot.append(button);
      if (index === (activeIndex >= 0 ? activeIndex : Math.max(0,latest))) showPeriod();
    });
  }

  modeButtons.forEach(button => {
    button.onclick = () => {
      seriesKey = button.dataset.series;
      modeButtons.forEach(mode => mode.setAttribute('aria-pressed',String(mode === button)));
      drawChart();
    };
  });

  function render() {
    const year = el('year').value;
    const quarters = el('quarter');
    for (const option of quarters.options) {
      option.disabled = !periods.some(p => p.startsWith(year) && p.endsWith(option.value));
    }
    if (quarters.selectedOptions[0]?.disabled) quarters.value = '';
    const range = periods.filter(p => p.startsWith(year) && p.endsWith(quarters.value));
    const match = (id, value) => !el(id).value || el(id).value === value;
    const term = el('search').value.trim().toLowerCase();
    filtered = rows.filter(r => range.includes(r.periode) && match('sector', r.industri)
      && match('province', r.provinsi) && match('region', r.wilayah) && match('capital', r.modal)
      && (!term || Object.values(r).join(' ').toLowerCase().includes(term)));
    const total = sum(filtered);
    const metrics = [['Total realisasi',filtered.length ? money(total) : 'Tanpa data'],
      ...['PMDN','PMA'].map(type => {
        const list = filtered.filter(r => r.modal === type);
        return [type, list.length ? money(sum(list)) : '—'];
      }), ['Wilayah tercatat',fmt(new Set(filtered.map(r => r.provinsi + '/' + r.wilayah)).size)]];
    el('metrics').innerHTML = metrics.map(([label,value]) => `<article>${label}<b>${value}</b></article>`).join('');
    trend(filtered, range);
    const level = provinceFilter.value ? 'wilayah' : 'provinsi';
    const key = el('group').value === 'industri' ? 'industri' : level;
    const values = new Map();
    for (const row of filtered) values.set(row[key],(values.get(row[key]) ?? 0) + row.rupiah);
    const ranking = [...values].filter(([,value]) => value > 0).sort((a,b) => b[1]-a[1]);
    el('ranking').replaceChildren();
    for (const [name, value] of ranking) {
      const pct = 100*value/total;
      const line = document.createElement('div');
      line.className = 'rank';
      line.innerHTML = `<div class="row"><span></span><b>${fmt(pct)}%</b></div><div class="track"><div style="width:${pct}%"></div></div>`;
      line.querySelector('span').textContent = short(name) + ' · ' + money(value);
      el('ranking').append(line);
    }
    if (!ranking.length) el('ranking').textContent = 'Tidak ada realisasi positif.';
    el('count').textContent = fmt(filtered.length) + ' baris ringkasan · Total Rp ' + fmt(total) + ' · M = miliar, T = triliun.';
    el('download').disabled = !filtered.length;
    page = 1;
    table();
  }

  function table() {
    el('body').replaceChildren();
    for (const r of filtered.slice((page-1)*10, page*10)) {
      const tr = el('body').insertRow();
      for (const value of [r.periode, r.provinsi, r.wilayah, r.industri, r.modal, fmt(r.rupiah)]) {
        tr.insertCell().textContent = value;
      }
    }
    const pages = Math.max(1,Math.ceil(filtered.length/10));
    el('prev').disabled = page === 1;
    el('next').disabled = page === pages;
    el('page').textContent = page + ' / ' + pages;
  }

  el('prev').onclick = () => { page--; table(); };
  el('next').onclick = () => { page++; table(); };
  el('filters').onchange = event => {
    if (event.target === provinceFilter) updateDistricts();
    render();
  };
  el('group').onchange = el('search').oninput = render;
  el('filters').onreset = () => {
    el('search').value = '';
    el('group').selectedIndex = 0;
    setTimeout(() => { updateDistricts(); render(); },0);
  };
  el('download').onclick = () => {
    const quote = value => '"' + String(value).replaceAll('"','""') + '"';
    const csv = [Object.keys(rows[0]), ...filtered.map(r => Object.values(r))]
      .map(record => record.map(quote).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF',csv], {type:'text/csv;charset=utf-8'}));
    link.download = 'Investasi_Industri_Indonesia.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  };

  const scope = el('rule-province');
  const industryFilter = el('rule-industry');
  const industriesByProvince = new Map(provinces.map(province => [province,new Set()]));
  for (const row of rows) industriesByProvince.get(row.provinsi).add(row.industri);
  provinces.forEach(name => scope.add(new Option(name)));

  function showIndustries() {
    const previous = industryFilter.value;
    const industries = scope.value === 'Indonesia' ? unique('industri') : [...industriesByProvince.get(scope.value)];
    industryFilter.replaceChildren(...industries.sort((a,b) => a.localeCompare(b,'id'))
      .map(name => new Option(name,name)));
    const best = rules[scope.value].aturan[0];
    if (industries.includes(previous)) industryFilter.value = previous;
    else if (best) industryFilter.value = best.a;
    showRules();
  }

  function showRules() {
    const result = rules[scope.value];
    const matches = result.aturan.filter(rule => rule.a === industryFilter.value);
    el('note').textContent = matches.length
      ? fmt(matches.length) + ' sinyal terkait dari ' + fmt(result.observasi) + ' observasi aktif di ' + scope.value + '.'
      : 'Belum ada pola yang memenuhi ambang untuk industri ini di ' + scope.value + '.';
    el('opportunity-results').replaceChildren(...matches.map(rule => {
      const card = document.createElement('article');
      card.className = 'opportunity-card';
      const heading = document.createElement('h3');
      heading.textContent = rule.b;
      const summary = document.createElement('p');
      summary.textContent = fmt(rule.ab) + ' dari ' + fmt(rule.na) + ' observasi saat industri acuan aktif';
      const stats = document.createElement('dl');
      const values = [
        ['Confidence',fmt(rule.confidence*100)+'%'],
        ['Frekuensi dasar',fmt(100*rule.nb/rule.n)+'%'],
        ['Lift',fmt(rule.lift)+'×'],
        ['Support',fmt(rule.support*100)+'%']
      ];
      for (const [label,value] of values) {
        const group = document.createElement('div');
        const term = document.createElement('dt');
        const number = document.createElement('dd');
        term.textContent = label;
        number.textContent = value;
        group.append(term,number);
        stats.append(group);
      }
      const comparison = document.createElement('div');
      comparison.className = 'signal-comparison';
      comparison.setAttribute('aria-hidden','true');
      for (const value of [rule.confidence,rule.nb/rule.n]) {
        const bar = document.createElement('span');
        bar.style.width = 100*value+'%';
        comparison.append(bar);
      }
      card.append(heading,summary,comparison,stats);
      return card;
    }));
  }
  industryFilter.onchange = showRules;
  scope.onchange = showIndustries;
  showIndustries();
  render();
}
