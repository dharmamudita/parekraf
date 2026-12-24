const quartersInYear = 4;
const minimumForecastQuarters = 12;
const quarterIndex = period => Number(period.slice(0,4))*4 + Number(period.at(-1))-1;

function forecastTotal(values) {
  return values.reduce((total,value) => total+value,0);
}

function projectQuarters(history, horizon, withTrend) {
  const annualChange = withTrend ? forecastTotal(history.slice(4).map((value,index) =>
    value-history[index]))/(history.length-4) : 0;
  const lastYear = history.slice(-4);
  return Array.from({length:horizon}, (_,index) => Math.max(0,
    lastYear[index%4]+annualChange*(1+Math.floor(index/4))));
}

function selectForecastModel(history) {
  const candidates = [
    {name:'Naif musiman', withTrend:false},
    {name:'Musiman dengan tren', withTrend:true}
  ];
  const windows = history.length-11;
  for (const candidate of candidates) {
    let error = 0;
    for (let end = 8; end+4 <= history.length; end++) {
      const actual = forecastTotal(history.slice(end,end+4));
      const projected = forecastTotal(projectQuarters(history.slice(0,end),4,candidate.withTrend));
      error += Math.abs(actual-projected);
    }
    candidate.mae = error/windows;
  }
  return {...candidates.sort((a,b) => a.mae-b.mae)[0],windows};
}

function setupForecast({rows,provinces,periods,money,fmt}) {
  const province = el('forecast-province');
  const district = el('forecast-district');
  const horizon = el('forecast-years');
  const output = el('forecast-result');
  const byProvince = new Map(provinces.map(name => [name,new Set()]));
  for (const row of rows) byProvince.get(row.provinsi).add(row.wilayah);
  provinces.forEach(name => province.add(new Option(name)));

  function updateDistricts() {
    district.length = 1;
    district.disabled = !province.value;
    if (district.disabled) return;
    [...byProvince.get(province.value)].sort((a,b) => a.localeCompare(b,'id'))
      .forEach(name => district.add(new Option(name)));
  }

  function render() {
    const location = district.value ? district.value + ', ' + province.value : province.value || 'Indonesia';
    const byQuarter = new Map();
    for (const row of rows) {
      if (province.value && row.provinsi !== province.value) continue;
      if (district.value && row.wilayah !== district.value) continue;
      byQuarter.set(row.periode,(byQuarter.get(row.periode) ?? 0)+row.rupiah);
    }
    const history = [];
    let previousQuarter = null;
    for (const period of periods) {
      const index = quarterIndex(period);
      if (previousQuarter !== null && index !== previousQuarter+1) history.length = 0;
      if (byQuarter.has(period)) history.push(byQuarter.get(period));
      else history.length = 0;
      previousQuarter = index;
    }
    output.replaceChildren();
    if (history.length < minimumForecastQuarters) {
      output.textContent = location + ' memiliki ' + history.length +
        ' triwulan tercatat berturut-turut sampai periode terbaru. Diperlukan minimal 12 untuk menghitung proyeksi.';
      return;
    }

    const model = selectForecastModel(history);
    const projected = projectQuarters(history, Number(horizon.value)*quartersInYear,model.withTrend);
    const lastPeriod = periods.at(-1);
    const lastQuarterIndex = quarterIndex(lastPeriod);
    function label(offset) {
      const index = lastQuarterIndex+offset;
      const quarter = ['I','II','III','IV'][index%4];
      return 'TW ' + quarter + ' ' + Math.floor(index/4);
    }

    const heading = document.createElement('h3');
    heading.textContent = location;
    const evaluation = document.createElement('p');
    evaluation.className = 'forecast-evaluation';
    evaluation.textContent = model.name + ' · Rata-rata galat historis ' + money(model.mae) +
      ' per 4 triwulan · ' + model.windows + ' jendela uji untuk pemilihan model';
    const limitation = document.createElement('p');
    limitation.className = 'forecast-evaluation';
    limitation.textContent = 'Estimasi memakai ' + history.length + ' triwulan. ' +
      (model.windows > 1 ? 'Jendela uji empat triwulan saling tumpang tindih. ' : '') +
      (Number(horizon.value) > 1 ? 'Hasil setelah tahun pertama meneruskan pola model.' : '');

    const actual = forecastTotal(history.slice(-4));
    const blocks = [{name:'Realisasi terakhir',amount:actual,period:label(-3)+' – '+label(0)}];
    let previous = actual;
    for (let i=0;i<projected.length;i+=4) {
      const amount = forecastTotal(projected.slice(i,i+4));
      const change = previous > 0 ? (amount/previous-1)*100 : null;
      const direction = Math.abs(amount-previous) < 1 ? 'Datar' : amount > previous ? 'Naik' : 'Turun';
      const percentage = change !== null && Math.abs(change) < 0.01 ? '<0,01%' : fmt(Math.abs(change))+'%';
      const comparison = change === null ? direction + ' · pembanding Rp 0' :
        direction + (direction === 'Datar' ? '' : ' ' + percentage);
      blocks.push({name:'Proyeksi tahun '+(i/4+1),amount,period:label(i+1)+' – '+label(i+4),comparison,direction});
      previous = amount;
    }
    const max = Math.max(1,...blocks.map(block => block.amount));
    const cards = document.createElement('div');
    cards.className = 'forecast-cards';
    for (const block of blocks) {
      const card = document.createElement('article');
      card.className = block.comparison ? 'forecast-card is-projection' : 'forecast-card';
      const name = document.createElement('h4');
      name.textContent = block.name;
      const period = document.createElement('p');
      period.textContent = block.period;
      const amount = document.createElement('b');
      amount.textContent = money(block.amount);
      const track = document.createElement('div');
      track.className = 'track';
      track.setAttribute('aria-hidden','true');
      const fill = document.createElement('div');
      fill.style.width = 100*block.amount/max+'%';
      track.append(fill);
      card.append(name,period,amount,track);
      if (block.comparison) {
        const comparison = document.createElement('p');
        comparison.className = 'direction direction-' + block.direction.toLowerCase();
        comparison.textContent = block.comparison + ' dibanding 4 triwulan sebelumnya';
        card.append(comparison);
      }
      cards.append(card);
    }
    output.append(heading,cards,evaluation,limitation);
  }

  province.onchange = () => { updateDistricts(); render(); };
  district.onchange = horizon.onchange = render;
  el('forecast-form').onsubmit = event => { event.preventDefault(); render(); };
  updateDistricts();
  render();
  return (name,area) => {
    province.value = name;
    updateDistricts();
    if (area && ![...district.options].some(option => option.value === area)) {
      district.add(new Option(area+' (belum tercatat)',area));
    }
    district.value = area;
    render();
  };
}
