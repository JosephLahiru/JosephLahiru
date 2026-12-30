// Run with Node.js, FFmpeg (libass) and Noto Sans Mono CJK JP installed.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const assets = fileURLToPath(new URL('../res/', import.meta.url));
const w = 540, h = 226, frames = 26, rate = '100/7';
const rgb = ['-f','rawvideo','-pix_fmt','rgb24'];
const ff = (args, input) => execFileSync('ffmpeg', ['-v','error','-y',...args],
  {input, maxBuffer: 32 * 1024 * 1024});
const film = ff(['-i',join(assets,'chappie.gif'), ...rgb, '-']);
if (film.length !== w*h*3*frames) throw Error('Unexpected source dimensions or timing');

// Render one reusable strip of glyph masks instead of drawing text per frame.
const letters = '0123456789AZXY<>+=:アカサタナハマヤラワイキシチニヒミリウクスツヌフムユルエケセテネヘメレオコソトノホモヨロ';
const cell = 14, strip = cell * letters.length;
function glyphs() {
  const dir = mkdtempSync(join(tmpdir(), 'glyphs-'));
  try {
    const file = join(dir, 'atlas.ass');
    writeFileSync(file, `[Script Info]
ScriptType: v4.00+
PlayResX: ${strip}
PlayResY: ${cell}
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans Mono CJK JP,16,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
` + [...letters].map((letter,i) =>
      `Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,{\\pos(${i*cell+7},7)}${letter}`).join('\n'));
    return ff(['-f','lavfi','-i',`color=black:s=${strip}x${cell}`,'-vf',`ass=${file}`,
      '-frames:v','1','-pix_fmt','gray','-f','rawvideo','-']);
  } finally {
    rmSync(dir,{recursive:true});
  }
}
const atlas = glyphs();
let seed = 83;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const streams = Array.from({length: 40}, (_, i) => ({
  x: i*cell-7, phase: random(), rows: 19 + Math.floor(random()*10),
  length: 7 + Math.floor(random()*10), brightness: .48 + .52*random(),
  codes: Array.from({length: 30}, () => Math.floor(random()*letters.length)),
}));

// Soften the rain across the moving visor and keep the robot's metallic highlights.
const focus = new Float32Array(w*h);
for (let i=0; i<focus.length; ++i) {
  const x = i%w, y = Math.floor(i/w);
  focus[i] = Math.exp(-(((x-262)/93)**4 + ((y-78)/95)**4));
}
const output = new Uint8ClampedArray(film.length);
for (let frame=0; frame<frames; ++frame) {
  const offset = frame*w*h*3;
  for (let i=0; i<w*h; ++i) {
    const p = offset+i*3;
    const lum = (film[p]*.25 + film[p+1]*.6 + film[p+2]*.15)/255;
    const light = Math.pow(lum,1.12)*(.33 + .63*focus[i] + .33*Math.max(0,(Math.floor(i/w)-135)/91))*(i%(2*w)<w ? .94 : 1);
    output[p] = 126*light;
    output[p+1] = 6+249*light;
    output[p+2] = 5+184*light;
  }
  const mask = new Uint8ClampedArray(w*h);
  // Each stream travels exactly one period over the original clip.
  for (const s of streams) {
    const head = (s.phase + frame/frames)*s.rows;
    for (let row=0; row*cell<h; ++row) {
      const age = (head-row+s.rows)%s.rows;
      if (age>=s.length) continue;
      const level = s.brightness*(age<1 ? 1.45 : (1-age/s.length)**1.6);
      const code = s.codes[row];
      for (let y=0; y<cell && row*cell+y<h; ++y) {
        for (let x=0; x<cell; ++x) {
          if (s.x+x<0 || s.x+x>=w) continue;
          const i = (row*cell+y)*w+s.x+x;
          mask[i] = atlas[y*strip+code*cell+x]*level*(1-.91*focus[i]);
        }
      }
    }
  }
  for (let i=0; i<mask.length; ++i) {
    const p = offset+i*3;
    const glow = ((mask[i-1]||0)+(mask[i+1]||0)+(mask[i-w]||0)+(mask[i+w]||0))*.065;
    const ink = mask[i];
    output[p] += ink*.18 + Math.max(0,ink-165)*1.65;
    output[p+1] += ink + glow;
    output[p+2] += ink*.47 + glow*.3 + Math.max(0,ink-175);
  }
}
ff([...rgb,'-s',`${w}x${h}`,'-r',rate,'-i','-','-filter_complex',
  'split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none',
  '-loop','0',join(assets,'chappie-rain.gif')],output);
