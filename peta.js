function setupMap({rows, provinces, money, fmt, short, showData, showOpportunities, showForecast}) {
  function profiles(list, key) {
    const result = new Map();
    for (const row of list) {
      const name = key ? row[key] : 'Indonesia';
      if (!result.has(name)) result.set(name, {name, total:0, industries:new Map()});
      const profile = result.get(name);
      profile.total += row.rupiah;
      profile.industries.set(row.industri, (profile.industries.get(row.industri) ?? 0) + row.rupiah);
    }
    return result;
  }

  const national = profiles(rows,'provinsi');
  const nationalProfile = profiles(rows).get('Indonesia');
  const nationalTotal = rows.reduce((total,row) => total+row.rupiah,0);
  const map = el('invest-map');
  const tooltip = el('map-tooltip');
  const panel = tooltip.parentElement;
  const mapProvince = el('map-province');
  const mapRegion = el('map-region');
  provinces.forEach(name => mapProvince.add(new Option(name)));
  let local = new Map();
  let mapped = new Set();

  function placeTooltip(x,y) {
    const bounds = panel.getBoundingClientRect();
    const left = Math.max(8,Math.min(x-bounds.left+14,bounds.width-tooltip.offsetWidth-8));
    const top = Math.max(8,Math.min(y-bounds.top+14,bounds.height-tooltip.offsetHeight-8));
    tooltip.style.transform = `translate(${left}px,${top}px)`;
  }

  function showProfile() {
    const province = mapProvince.value;
    const district = mapRegion.value;
    const base = national.get(province);
    const profile = district ? local.get(district) : province ? base : nationalProfile;
    const scope = district ? province : 'Indonesia';
    const baseTotal = district ? base.total : nationalTotal;
    el('region-name').textContent = district || province || 'Indonesia';
    el('region-amount').textContent = profile ? money(profile.total) :
      province ? 'Belum tercatat' : money(nationalTotal);
    el('region-share').textContent = province ?
      (profile && baseTotal ? fmt(100*profile.total/baseTotal) + '% dari realisasi ' + scope :
        'Belum ada nilai realisasi tercatat untuk wilayah ini.') :
      'Realisasi sektor sekunder selama periode pelaporan';
    el('historical-location').hidden = !district || mapped.has(district);
    const industries = profile?.industries ?? new Map();
    el('region-industries').replaceChildren(...[...industries].filter(([,value]) => value>0)
      .sort((a,b) => b[1]-a[1]).slice(0,3).map(([name,value]) => {
        const li = document.createElement('li');
        const industry = document.createElement('span');
        const amount = document.createElement('b');
        industry.textContent = short(name);
        amount.textContent = money(value);
        li.append(industry,amount);
        return li;
      }));
    for (const path of map.querySelectorAll('path')) path.setAttribute('aria-pressed',String(path.dataset.name === district));
  }

  function chooseProvince(focusMap = false) {
    tooltip.hidden = true;
    const province = mapProvince.value;
    const localRows = rows.filter(row => row.provinsi === province);
    local = profiles(localRows,'wilayah');
    const shapes = province ? indonesiaBoundaries[province].districts :
      Object.fromEntries(provinces.map(name => [name,indonesiaBoundaries[name].path]));
    mapRegion.length = 1;
    // Put recorded names first and retain boundaries without any reported value.
    [...new Set([...local.keys(),...Object.keys(shapes)])].sort((a,b) => a.localeCompare(b,'id'))
      .filter(name => province && (!Object.hasOwn(shapes,name) || local.has(name) ||
        ![...local.keys()].some(key => districtKey(key) === districtKey(name))))
      .forEach(name => mapRegion.add(new Option(name)));
    el('district-control').hidden = !province;
    el('map-reset').hidden = !province;
    el('map-view').textContent = province || 'Indonesia';
    map.classList.toggle('map-national',!province);
    map.setAttribute('aria-label',province ? 'Peta kabupaten dan kota di ' + province : 'Peta provinsi Indonesia');
    const lookup = new Map([...local.keys()].map(name => [districtKey(name),name]));
    const totals = province ? local : national;
    const peak = Math.max(1,...[...totals.values()].map(profile => profile.total));
    map.replaceChildren();
    mapped = new Set();
    for (const [shapeName, pathData] of Object.entries(shapes)) {
      const name = (province && lookup.get(districtKey(shapeName))) || shapeName;
      mapped.add(name);
      const profile = totals.get(name);
      const path = document.createElementNS(map.namespaceURI,'path');
      path.dataset.name = name;
      path.setAttribute('d',pathData);
      path.style.fill = profile ? `hsl(217 66% ${91 - 61*Math.sqrt(Math.max(0,profile.total)/peak)}%)` : '#dedfe2';
      const description = name + ' · ' + (profile ? money(profile.total) : 'Belum tercatat');
      path.setAttribute('tabindex','0');
      path.setAttribute('role','button');
      path.setAttribute('aria-label',description);
      function reveal(x,y) {
        tooltip.querySelector('strong').textContent = name;
        tooltip.querySelector('span').textContent = profile ? money(profile.total) : 'Belum tercatat';
        tooltip.hidden = false;
        placeTooltip(x,y);
      }
      path.onpointerenter = event => {
        if (event.pointerType !== 'touch') reveal(event.clientX,event.clientY);
      };
      path.onpointermove = event => { if (!tooltip.hidden) placeTooltip(event.clientX,event.clientY); };
      path.onpointerleave = () => { tooltip.hidden = true; };
      path.onfocus = () => {
        const rect = path.getBoundingClientRect();
        reveal(rect.left+rect.width/2,rect.top+rect.height/2);
      };
      path.onblur = () => { tooltip.hidden = true; };
      function choose() {
        tooltip.hidden = true;
        if (province) {
          mapRegion.value = name;
          showProfile();
        } else {
          mapProvince.value = name;
          chooseProvince(true);
        }
      }
      path.onclick = choose;
      path.onkeydown = event => {
        if (event.key === 'Escape') tooltip.hidden = true;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          choose();
        }
      };
      map.append(path);
    }
    const {x,y,width,height} = map.getBBox();
    map.setAttribute('viewBox',`${x-9} ${y-9} ${width+18} ${height+18}`);
    showProfile();
    if (focusMap) mapRegion.focus({preventScroll:true});
  }

  mapProvince.onchange = () => chooseProvince();
  mapRegion.onchange = showProfile;
  el('map-reset').onclick = () => {
    mapProvince.value = '';
    chooseProvince();
    mapProvince.focus({preventScroll:true});
  };
  el('region-data').onclick = () => showData(mapProvince.value,mapRegion.value);
  el('region-opportunities').onclick = () => showOpportunities(mapProvince.value);
  el('region-forecast').onclick = () => showForecast(mapProvince.value,mapRegion.value);
  chooseProvince();
}

function districtKey(name) {
  const key = name.toLowerCase()
    .replace(/^(kabupaten|kota) adm(?:inistrasi)?\.? /,'$1 ')
    .replace(/[\s.-]+/g,'');
  const aliases = {
    kabupatenkepahiyang:'kabupatenkepahiang',
    kotakepulauanseribu:'kabupatenkepulauanseribu',
    kabupatenmahakamulu:'kabupatenmahakamhulu',
    kabupatenpangkajene:'kabupatenpangkajenekepulauan',
    kabupatensidrap:'kabupatensidenrengrappang',
    kabupatentajounauna:'kabupatentojounauna',
    kabupatenkepulauansiautagulandangbiaro:'kabupatensiautagulandangbiaro',
    kabupatenkepmentawai:'kabupatenkepulauanmentawai',
    kotasawahlunto:'kotasawalunto'
  };
  return aliases[key] ?? key;
}
