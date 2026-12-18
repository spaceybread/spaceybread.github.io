// A tree through the seasons in ASCII, drawn on the #waves canvas behind the pages.
// Pass 1 works out one colour + character per cell; pass 2 stamps the glyphs.
(function () {
  const CELL_W = 6, CELL_H = 10, FONT = '9.5px Menlo, Consolas, "DejaVu Sans Mono", monospace';
  const CHARS = ' .-:;=+ixo*%#08'; // dim -> bright
  const FPS = 24, SPEED = 1;

  // Summer starts in March, fall in August, winter in November (0 = January).
  // ?season=summer, fall or winter in the URL shows that one instead.
  const seasonOf = month => (month >= 10 || month <= 1) ? 'winter' : month >= 7 ? 'fall' : 'summer';

  // leaf: from dark to bright; shade: their unlit side; paper: background, top and bottom
  const SEASONS = {
    summer: { // swaying leaves and fireflies
      leaf: ['#2f8f3e', '#5cb545', '#b9dc50'], shade: '#0f2e1c', paper: ['#050607', '#050607']
    },
    fall: { // dusk and falling leaves, colours after media/tree-madison.jpeg
      leaf: ['#d8343a', '#f07a2c', '#f6c63c'], shade: '#35121f', paper: ['#07070f', '#34171c']
    },
    winter: { // snow (leaf is the snow's colour here, shade the needles') and fireworks
      leaf: ['#6f9cc4', '#c4dcec', '#ffffff'], shade: '#12352c', paper: ['#050607', '#050607']
    }
  };
  const asked = new URLSearchParams(location.search).get('season');
  const season = Object.hasOwn(SEASONS, asked) ? asked : seasonOf(new Date().getMonth());

  const canvas = document.getElementById('waves');
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) return; // no WebGL2: plain background

  const VERT = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const SCENE = `#version 300 es
  precision highp float;
  uniform vec2 grid, cell;
  uniform float t, levels;
  uniform bool summer, fall, winter;
  uniform vec3 leaf1, leaf2, leaf3, shade;
  out vec4 o;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v / 0.9375;
  }

  // 0..1 runs through the three leaf colours
  vec3 foliage(float x) {
    return x < 0.5 ? mix(leaf1, leaf2, x * 2.0) : mix(leaf2, leaf3, x * 2.0 - 1.0);
  }

  const float CLUMP = 0.62;                    // size of a clump of leaves
  const vec3 SKY = vec3(0.165, 0.435, 0.690), BARK = vec3(0.478, 0.333, 0.251), NEEDLES = vec3(0.227, 0.490, 0.361);
  const vec2 SUN = vec2(-0.6, 0.8);

  // Distances in limb(), boughs() and fireworks() are in units of the window height
  float limb(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 ab = b - a;
    float h = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    return length(p - a - ab * h) - mix(ra, rb, h);
  }
  float boughs(vec2 p, float A) {
    vec2 fork = vec2(A * 0.64, 0.80), tip = vec2(A * 0.24, 0.60);
    float w = limb(p, vec2(A + 0.05, 0.93), fork, 0.022, 0.014);
    w = min(w, limb(p, fork, tip, 0.014, 0.003));
    w = min(w, limb(p, fork, vec2(A * 0.50, 0.50), 0.009, 0.003));
    w = min(w, limb(p, mix(fork, tip, 0.45), vec2(A * 0.30, 0.84), 0.008, 0.003));
    w = min(w, limb(p, vec2(A * 0.86, 0.88), vec2(A * 0.80, 0.52), 0.010, 0.003));
    return min(w, limb(p, vec2(A + 0.05, 0.36), vec2(A * 0.76, 0.24), 0.012, 0.003));
  }
  // Fireworks: three launchers, each with a 30% chance of one shell every 15 seconds.
  // Returns colour and brightness at u; glow is the light thrown on the snow.
  vec4 fireworks(vec2 u, float A, out vec3 glow) {
    vec4 best = vec4(0);
    glow = vec3(0);
    for (float n = 0.0; n < 3.0; n++) {
      float slot = t / 15.0 + n * 0.37, k = floor(slot), age = fract(slot) * 15.0;
      vec2 seed = vec2(k, n * 13.0 + 2.0);
      if (age > 4.2 || hash(seed) > 0.3) continue;
      vec2 c = vec2(A * mix(0.14, 0.60, hash(seed + 3.0)), mix(0.30, 0.66, hash(seed + 5.0)));
      float dye = floor(hash(seed + 9.0) * 5.0);
      vec3 hue = dye < 1.0 ? vec3(1.0, 0.78, 0.30) : dye < 2.0 ? vec3(1.0, 0.36, 0.36)
               : dye < 3.0 ? vec3(0.40, 0.95, 0.50) : dye < 4.0 ? vec3(0.40, 0.80, 1.0) : vec3(0.85, 0.55, 1.0);
      float a = age - 1.3;
      if (a < 0.0) {                           // climbing, with a short trail
        float y = c.y * (1.0 - a * a / 1.69);
        float below = y - u.y;
        if (abs(u.x - c.x) < 0.004 && below > 0.0 && below < 0.07) best = vec4(1.0, 0.8, 0.5, 0.65 * (1.0 - below / 0.07));
        continue;
      }
      float size = mix(0.15, 0.25, hash(seed + 11.0)) * (1.0 - exp(-2.4 * a));
      float fade = 1.0 - smoothstep(1.3, 2.9, a);
      vec2 q = u - c + vec2(0.0, 0.022 * a * a);
      float rad = length(q), turn = atan(q.y, q.x) / 6.2832 + 0.5;
      for (float ring = 0.0; ring < 2.0; ring++) {
        float spokes = ring == 0.0 ? 20.0 : 11.0;
        float at = turn * spokes + 0.37 * ring, spoke = mod(floor(at), spokes);
        float tip = size * (ring == 0.0 ? 1.0 : 0.55) * (0.82 + 0.28 * hash(seed + vec2(spoke, ring + 17.0)));
        float wide = abs(fract(at) - 0.5) / spokes * 6.2832 * rad;
        float tail = (tip - rad) / (0.35 * size + 0.004);
        if (wide > 0.0055 || tail < 0.0 || tail > 1.0) continue;
        float spark = (1.0 - 0.75 * tail) * fade * (0.75 + 0.5 * hash(u * 900.0 + floor(t * 9.0)));
        if (spark > best.a) best = vec4(mix(hue, vec3(1), 0.55 * (1.0 - tail) * exp(-1.5 * a)), spark);
      }
      float flash = exp(-9.0 * a) * smoothstep(0.05, 0.0, rad);
      if (flash > best.a) best = vec4(vec3(1.0, 0.97, 0.9), flash);
      glow += hue * fade * exp(-1.3 * a) * exp(-3.0 * length(u - c));
    }
    return best;
  }

  void main() {
    vec2 id = floor(gl_FragCoord.xy);
    vec2 p = (id + 0.5) * cell / 100.0;        // 1 unit = 100 css px, y up
    float H = grid.y * cell.y / 100.0, A = grid.x * cell.x / (grid.y * cell.y);
    vec2 u = p / H;
    float grain = hash(id) - 0.5;
    float wind = winter ? 0.6 : 1.0;
    vec2 breeze = summer ? vec2(p.x * 0.32 + 0.5 * sin(t * 0.23), p.y * 0.24 + 0.5 * cos(t * 0.19))
                : fall ? vec2(p.x * 0.32, p.y * 0.24 + t * 0.20)
                : vec2(p.x * 0.32 + t * 0.34 * wind, p.y * 0.22 - t * 0.05);
    float gust = smoothstep(0.42, 0.75, fbm(breeze));

    // Sky
    float air = fbm(vec2(p.x * 0.5 + (winter ? t * 0.10 : 0.0), p.y * 1.8 + (fall ? t * 0.06 : 0.0)));
    float v = 0.03 + 0.17 * air * air + 0.10 * gust * air;
    vec3 col = SKY * (0.25 + 0.45 * air);

    vec3 glow = vec3(0);
    if (winter) {
      vec4 fire = fireworks(u, A, glow);
      if (fire.a > 0.06) { v = 0.08 + 0.85 * fire.a; col = fire.rgb * (0.55 + 0.60 * fire.a); }
    }

    vec2 sun_at = SUN;
    if (fall) {                                // dusk: ember at the horizon, rose, then indigo
      sun_at = normalize(vec2(-0.90, 0.10));
      float low = 1.0 - u.y;
      vec3 sky = mix(vec3(0.20, 0.20, 0.46), vec3(0.62, 0.28, 0.42), smoothstep(0.30, 0.72, low));
      sky = mix(sky, vec3(1.0, 0.47, 0.20), smoothstep(0.66, 1.0, low));
      float cloud = smoothstep(0.42, 0.72, fbm(vec2(p.x * 0.34 + t * 0.015, p.y * 1.7 + 4.0)));
      v = 0.07 + 0.05 * air + 0.08 * smoothstep(0.45, 1.0, low) * (0.35 + 0.65 * air) + 0.09 * cloud * smoothstep(0.25, 0.8, low);
      col = sky * (0.34 + 0.34 * smoothstep(0.4, 1.0, low) + 0.40 * cloud);
      if (hash(id + 301.0) > 0.9965 && u.y > 0.45) { // first stars
        v = 0.10; col = vec3(0.75, 0.78, 0.95) * (0.55 + 0.35 * sin(t * 0.8 + grain * 60.0));
      }
    }

    // Wood
    vec2 swing = summer                        // side to side, widest at the tips on the left
      ? mix(1.5, 0.6, u.x / A) * vec2(0.13 * sin(t * 0.95 + p.x * 0.45 - p.y * 0.35) + 0.04 * sin(t * 2.2 + p.x * 1.6),
                                      0.05 * sin(t * 1.15 + p.x * 0.7))
      : (fall ? vec2(-0.15, -0.70) : vec2(-1.0, -0.25)) * wind * (0.10 * gust + 0.03 * sin(t * 1.9 + p.x * 1.5 + p.y) * (0.3 + gust));
    vec2 still = (p - swing * smoothstep(0.25, 0.8, u.y) * 0.6) / H;
    bool wood = boughs(still, A) < 0.0;

    // Foliage: clumps on a jittered lattice, kept where a bough holds them
    vec2 bent = (p - swing) / CLUMP, base = floor(bent);
    bool leafy = false;
    float top = -1.0, tone = 0.0; vec2 lean = vec2(0);
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 c = base + vec2(i, j);
      vec2 mid = c + 0.15 + 0.7 * vec2(hash(c + 5.0), hash(c + 23.0));
      float size = 0.55 + 0.45 * hash(c + 37.0);
      vec2 off = (bent - mid) / size;
      float ragged = length(off) * (0.70 + 0.6 * noise(bent * CLUMP * 7.0 + c * 3.1));
      if (ragged >= 1.0) continue;

      vec2 m = mid * CLUMP / H;
      if (hash(c + 61.0) >= 0.85 * smoothstep(1.1, 0.6, boughs(m, A) / 0.085)) continue;
      float tall = sqrt(1.0 - ragged * ragged) * size + 0.3 * hash(c + 11.0);
      if (tall > top) {
        top = tall; leafy = true; lean = off;
        tone = 0.30 * hash(c + 83.0) + 0.70 * smoothstep(0.25, 0.75, noise(m * 4.5 + 3.0));
      }
    }

    if (leafy) {
      float tufts = fbm(bent * CLUMP * 8.0 + 0.35 * gust * vec2(sin(t * 1.3 + p.y * 2.0), sin(t * 1.7 + p.x * 2.0)));
      float sun = clamp(0.5 + 0.55 * dot(lean, sun_at), 0.0, 1.0);
      float light = sun * (0.45 + 1.0 * tufts) * 1.0375 * (0.80 + 0.45 * gust);
      v = 0.10 + 0.95 * light;
      col = mix(shade, foliage(clamp(tone + 0.5 * (tufts - 0.5), 0.0, 1.0)), smoothstep(0.12, 0.55, light));
      col *= 0.55 + 0.6 * smoothstep(0.1, 0.7, light);
      if (fall) {                              // dimmer and bluer higher up, warm near the horizon
        col *= mix(vec3(1.02, 0.84, 0.74), vec3(0.66, 0.54, 0.74), smoothstep(0.25, 0.95, u.y));
        v *= 0.92;
      }
      if (winter) {                            // needles below, snow on whatever faces up
        float cap = smoothstep(0.0, 0.35, lean.y + 0.25 * lean.x * SUN.x + 1.1 * (tufts - 0.5));
        v = mix(0.10 + 0.55 * light, 0.42 + 0.60 * light, cap);
        col = mix(mix(shade, NEEDLES, smoothstep(0.1, 0.5, light)), foliage(clamp(light * 1.5 - 0.1, 0.0, 1.0)), cap);
      }
    } else if (wood) {
      float grooves = fbm(vec2(p.x * 9.0, p.y * 1.6));
      v = 0.30 + 0.40 * grooves;
      col = BARK * (0.60 + 1.0 * grooves);
    }
    if (winter && !leafy && boughs(still, A) > -0.004 && boughs(still - vec2(0.0, 0.013), A) < 0.0) {
      v = 0.75 + 0.2 * grain; col = leaf2;     // snow lying along the top of the wood
    }

    if (leafy) col += 0.45 * glow * v;  // fireworks light up the snow

    // Falling leaves, nearly straight down
    const vec2 DOWN = vec2(-0.08, -0.997);
    vec2 w = vec2(dot(p, DOWN), dot(p, vec2(-DOWN.y, DOWN.x)));
    vec2 raft = vec2(w.x - t * 0.42, w.y + 0.16 * sin(w.x * 1.5 + t * 0.7)) / 0.75;
    vec2 tile = floor(raft);
    float pick = hash(tile + 41.0);
    if (fall && pick < 0.45) {
      vec2 drift = 0.15 * vec2(sin(t * 1.3 + pick * 60.0), cos(t * 1.7 + pick * 90.0));
      vec2 at = fract(raft) - (0.3 + 0.4 * vec2(hash(tile + 7.0), hash(tile + 19.0))) - drift;
      float turn = t * 1.3 + pick * 90.0;
      at = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at;
      float leaf = 1.0 - smoothstep(0.6, 1.0, length(at * vec2(6.5, 11.0)));
      v = mix(v, 0.75 + 0.3 * grain, leaf);
      col = mix(col, foliage(hash(tile + 3.0)), leaf);
    }

    // Fireflies: each wanders around its own spot, flashing up fast and fading slowly
    const float FLIES = 20.0;
    float ember = 0.0;
    if (summer) for (float n = 0.0; n < FLIES; n++) {
      vec4 h = vec4(hash(vec2(n, 3.0)), hash(vec2(n, 11.0)), hash(vec2(n, 29.0)), hash(vec2(n, 47.0)));
      float blink = fract(t / mix(3.5, 6.5, h.z) + h.w);
      float lamp = smoothstep(0.0, 0.10, blink) * (1.0 - smoothstep(0.20, 0.60, blink));
      if (lamp <= 0.0) continue;
      vec2 fly = vec2(A * mix(0.04, 0.96, (n + h.x) / FLIES), mix(0.07, 0.68, h.y));
      fly += 0.060 * vec2(sin(t * mix(0.20, 0.36, h.x) + h.z * 40.0), 0.8 * sin(t * mix(0.18, 0.33, h.y) + h.w * 40.0));
      fly += 0.015 * vec2(sin(t * 0.9 + h.y * 50.0), cos(t * 1.1 + h.x * 50.0));
      vec2 away = p - fly * H;                 // 1 unit = 100 css px
      bool hidden = leafy && h.z < 0.4;        // some are behind the leaves
      if (!hidden) {
        float halo = lamp * exp(-dot(away, away) * 22.0);
        v += 0.20 * halo * (leafy ? 0.4 : 1.0);
        col += vec3(0.55, 0.60, 0.14) * halo * (leafy ? 0.6 : 1.0);
        if (abs(away.x) <= 0.5 * cell.x / 100.0 && abs(away.y) <= 0.5 * cell.y / 100.0) ember = max(ember, lamp);
      }
    }

    v = clamp(v + grain * 0.10 * smoothstep(0.02, 0.3, v), 0.0, 0.999);
    float glyph = floor(v * levels);

    if (ember > 0.0) {
      glyph = ember > 0.6 ? 10.0 : ember > 0.25 ? 6.0 : 1.0; // * + .
      col = vec3(0.98, 1.0, 0.48) * (0.45 + 0.55 * ember);
    }

    // Snowfall: far, middle and near flakes, one character each
    if (winter) for (float n = 0.0; n < 3.0; n++) {
      float room = 0.34 + 0.24 * n, speed = 0.30 + 0.28 * n;
      vec2 fall = p + t * speed * vec2(0.45 * wind, 1.0);
      vec2 tile = floor(fall / room) + 57.0 * n;
      float pick = hash(tile + 41.0);
      if (pick > 0.35 || (n == 0.0 && leafy)) continue;
      vec2 at = (fract(fall / room) - 0.25 - 0.5 * vec2(hash(tile + 7.0), hash(tile + 19.0))) * room;
      at.x -= 0.05 * sin(t * (0.6 + pick) + pick * 60.0);
      if (abs(at.x) < 0.5 * cell.x / 100.0 && abs(at.y) < 0.5 * cell.y / 100.0) {
        glyph = n == 0.0 ? 1.0 : n == 1.0 ? 6.0 : 10.0; // . + *
        col = n == 0.0 ? leaf1 : n == 1.0 ? leaf2 * 0.85 : leaf3;
      }
    }
    o = vec4(min(col, 1.0), glyph / 255.0);
  }`;

  const GLYPHS = `#version 300 es
  precision highp float;
  uniform sampler2D cells, atlas;
  uniform ivec2 cellPx;
  uniform int height;
  uniform vec3 paper, paperLow;
  out vec4 o;
  void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    px.y = height - 1 - px.y;                  // rows count from the top
    ivec2 id = px / cellPx, at = px - id * cellPx;
    ivec2 size = textureSize(cells, 0);
    vec4 c = texelFetch(cells, ivec2(id.x, size.y - 1 - id.y), 0);
    int g = int(c.a * 255.0 + 0.5);
    float ink = texelFetch(atlas, ivec2(g * cellPx.x + at.x, at.y), 0).a;
    float low = float(px.y) / float(height);
    o = vec4(mix(mix(paper, paperLow, low * low), c.rgb, ink), 1.0);
  }`;

  function program(frag) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]].forEach(([type, src]) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    });
    gl.linkProgram(p);
    return { p, u: name => gl.getUniformLocation(p, name) };
  }
  function texture(unit) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST));
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
    return tex;
  }

  const scene = program(SCENE), glyphs = program(GLYPHS);
  const cellTex = texture(0);
  texture(1); // glyph atlas stays bound to unit 1
  const fbo = gl.createFramebuffer();
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cols = 0, rows = 0, last = 0;
  let seconds = still.matches ? 20 : Date.now() / 1000 % 1200; // by the clock, so it carries on from page to page

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    cols = Math.ceil(w / CELL_W);
    rows = Math.ceil(h / CELL_H);
    if (!cols || !rows) return; // narrow screen: the column covers everything
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const cw = Math.round(CELL_W * dpr), ch = Math.round(CELL_H * dpr);
    cols = Math.ceil(canvas.width / cw);
    rows = Math.ceil(canvas.height / ch);

    const sheet = document.createElement('canvas');
    sheet.width = cw * CHARS.length;
    sheet.height = ch;
    const ctx = sheet.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    [...CHARS].forEach((c, i) => ctx.fillText(c, (i + 0.5) * cw / dpr, ch / dpr / 2));
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);

    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTex, 0);

    gl.useProgram(scene.p);
    gl.uniform2f(scene.u('grid'), cols, rows);
    gl.uniform2f(scene.u('cell'), CELL_W, CELL_H);
    gl.uniform1f(scene.u('levels'), CHARS.length);
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const look = SEASONS[season];
    Object.keys(SEASONS).forEach(name => gl.uniform1i(scene.u(name), name === season));
    look.leaf.forEach((hex, i) => gl.uniform3f(scene.u('leaf' + (i + 1)), ...rgb(hex)));
    gl.uniform3f(scene.u('shade'), ...rgb(look.shade));
    gl.useProgram(glyphs.p);
    gl.uniform1i(glyphs.u('cells'), 0);
    gl.uniform1i(glyphs.u('atlas'), 1);
    gl.uniform2i(glyphs.u('cellPx'), cw, ch);
    gl.uniform1i(glyphs.u('height'), canvas.height);
    gl.uniform3f(glyphs.u('paper'), ...rgb(look.paper[0]));
    gl.uniform3f(glyphs.u('paperLow'), ...rgb(look.paper[1]));
    draw();
  }

  const sceneTime = scene.u('t');
  function draw() {
    if (!cols || !rows) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, cols, rows);
    gl.useProgram(scene.p);
    gl.uniform1f(sceneTime, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(glyphs.p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(now) {
    if (still.matches) return;
    const dt = now - last;
    if (dt >= 1000 / FPS - 2) {
      last = now;
      seconds += Math.min(dt, 100) / 1000 * SPEED; // no jump after a hidden tab
      draw();
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  still.addEventListener('change', () => requestAnimationFrame(frame));
  resize();
  requestAnimationFrame(frame);
})();
