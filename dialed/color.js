const ColorMath = (() => {
  const wrap = h => ((h % 360) + 360) % 360;
  /** @param {number[]} hsb */
  function rgb([h, s, b]) {
    const channel = n => {
      const k = (n + wrap(h) / 60) % 6;
      return b / 100 * (1 - s / 100 * Math.max(0, Math.min(k, 4 - k, 1)));
    };
    return [channel(5), channel(3), channel(1)];
  }

  function lab(hsb) {
    const [r,g,b] = rgb(hsb).map(c => c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4);
    const d = 6/29;
    const f = t => t > d**3 ? Math.cbrt(t) : t/(3*d*d) + 4/29;
    const x = f((0.4124564*r + 0.3575761*g + 0.1804375*b)/0.95047);
    const y = f(0.2126729*r + 0.7151522*g + 0.0721750*b);
    const z = f((0.0193339*r + 0.1191920*g + 0.9503041*b)/1.08883);
    return [116*y-16, 500*(x-y), 200*(y-z)];
  }

  // CIEDE2000, все углы в градусах, kL = kC = kH = 1.
  /** @param {number[]} first @param {number[]} second */
  function deltaE([l1,a1,b1], [l2,a2,b2]) {
    const rad = Math.PI/180;
    const cos = x => Math.cos(x*rad);
    const ratio = c => Math.sqrt(c**7/(c**7 + 25**7));
    const g = (1-ratio((Math.hypot(a1,b1)+Math.hypot(a2,b2))/2))/2;
    const polar = (a,b) => {
      const x = a*(1+g);
      const c = Math.hypot(x,b);
      return [c, c === 0 ? 0 : wrap(Math.atan2(b,x)/rad)];
    };
    const [c1,h1] = polar(a1,b1);
    const [c2,h2] = polar(a2,b2);
    const c = (c1+c2)/2;
    let dh = h2-h1;
    let h = (h1+h2)/2;
    if (c1*c2 === 0) {
      dh = 0;
      h = h1+h2;
    } else if (Math.abs(dh)>180) {
      dh -= Math.sign(dh)*360;
      h += h < 180 ? 180 : -180;
    }
    const t = 1-0.17*cos(h-30)+0.24*cos(2*h)+0.32*cos(3*h+6)-0.20*cos(4*h-63);
    const rt = -2*ratio(c)*Math.sin(60*rad*Math.exp(-(((h-275)/25)**2)));
    const u = ((l1+l2)/2-50)**2;
    const L = (l2-l1)/(1+0.015*u/Math.sqrt(20+u));
    const C = (c2-c1)/(1+0.045*c);
    const H = 2*Math.sqrt(c1*c2)*Math.sin(dh*rad/2)/(1+0.015*c*t);
    return Math.sqrt(Math.max(0,L*L+C*C+H*H+rt*C*H));
  }

  const points = de => Math.round(1000*Math.exp(-Math.pow(de/24,1.25)))/100;
  const score = (a,b) => points(deltaE(lab(a),lab(b)));
  const day = date => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(date);

  function mulberry32(key) {
    let seed = 2166136261;
    for (const ch of key) seed = Math.imul(seed ^ ch.charCodeAt(0),16777619);
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ seed >>> 15, seed | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function palette(key, difficulty) {
    const random = mulberry32(key + ':' + difficulty);
    const int = (min,max) => min + Math.floor(random()*(max-min+1));
    const [s,b] = {easy:[40,45],hard:[15,20],extreme:[1,5]}[difficulty];
    const colors = [];
    const labs = [];
    while (colors.length < 5) {
      const h = int(0,359);
      if (colors.some(color => color[0] === h)) continue;
      const candidate = [h,int(s,100),int(b,100)];
      const value = lab(candidate);
      // Разные H могут выглядеть почти одинаково, особенно у тёмных и серых.
      if (labs.some(previous => deltaE(previous,value) < 5)) continue;
      colors.push(candidate);
      labs.push(value);
    }
    return colors;
  }
  return {rgb,lab,deltaE,points,score,day,mulberry32,palette};
})();
if (typeof module !== 'undefined') module.exports = ColorMath;
if (typeof window !== 'undefined') globalThis.ColorMath = ColorMath;
