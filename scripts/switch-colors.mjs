// スイッチ・コンセント色分け表（全部）を notes/ に書き出す。色は plans/my-house.json の色から。
import fs from 'node:fs';
const plan = JSON.parse(fs.readFileSync('plans/my-house.json', 'utf8'));
const W = 'ホワイト', B = 'ブラック', G = 'グレー';
// [id, 階, 部屋, 内容, 区分（標準/追加/標準・移動）, 種類]
const ROWS = [
  // 1 階
  ['sic-sw-1',1,'シューズクローク','北の壁の西側のスイッチ 1 つめ（玄関ホール／表札灯と車庫の間接照明／ポーチ の 3 つ）','標準・移動','スイッチ'],
  ['sic-sw-2',1,'シューズクローク','北の壁の西側のスイッチ 2 つめ（シューズクローク／1 階 北ホール の 2 つ）','標準・移動','スイッチ'],
  ['std-1f-out-shoes',1,'シューズクローク','西の壁のコンセント 2 口（スーツケースの所）','標準・移動','コンセント'],
  ['sic-ac-outlet',1,'シューズクローク','エアコン用コンセント（北の壁・エアコンの横）','追加','コンセント'],
  ['genkan-bench-outlet',1,'玄関','置きベンチ（買う物）の下のコンセント 2 口（東の壁の巾木の上・横向き・中心 FL+75。コンセントの左の端を框の先から 15cm 離す（玄関ドア側）。11/29 の打ち合わせで決めた位置）','追加','コンセント'],
  ['std-1f-sw-stairs',1,'階段','上り口のかってにスイッチ（1 階〜2 階・FL+900）','標準・変更','スイッチ'],
  ['stairs-under-outlet',1,'階段','階段下のコンセント 1 口','追加','コンセント'],
  ['powder-sw-halo',1,'おかえり洗面','右の壁のスイッチ（ミラーの間接照明）','追加','スイッチ'],
  ['hall-north-window-outlet',1,'ホール（北）','西の壁のコンセント 2 口（北の縦長窓のそば）','追加','コンセント'],
  ['std-1f-sw-wic',1,'WIC','スイッチ','標準','スイッチ'],
  ['std-1f-out-wic',1,'WIC','東の壁のコンセント 2 口','標準・移動','コンセント'],
  ['wic-out-upper-west',1,'WIC','北の壁の上のコンセント 2 口（上のハンガーパイプの奥）','追加','コンセント'],
  ['std-1f-sw-bath',1,'洗面脱衣室','浴室のスイッチ（照明／換気乾燥暖房機 の 2 つ）','標準','スイッチ'],
  ['std-1f-sw-wash',1,'洗面脱衣室','洗面脱衣室のスイッチ（2 つ: ダウンライト／ミラーの下の間接照明）','標準・移動','スイッチ'],
  ['wash-out-s10',1,'洗面脱衣室','南の壁・西寄りのコンセント 2 口（S10 のゴミ収集ステーション用）','標準','コンセント'],
  ['std-1f-out-washer',1,'洗面脱衣室','洗濯機用コンセント 2 口・アース付（洗濯機の上）','標準・移動','コンセント'],
  ['std-1f-out-wash',1,'洗面脱衣室','洗面台の下の棚の上・左奥のコンセント 2 口','標準・移動','コンセント'],
  ['wash-shelf-outlet-east',1,'洗面脱衣室','洗面台の下の棚の上・右奥のコンセント 2 口','追加','コンセント'],
  ['wash-storage-outlet',1,'洗面脱衣室','埋め込み収納の中のコンセント','追加','コンセント'],
  // 2 階
  ['std-2f-sw-stairs-top',2,'LDK','階段を上がった所のスイッチ（リビング 3 路）','標準','スイッチ'],
  ['std-2f-sw-toilet',2,'LDK','3 階への上り口のそばのスイッチ（リビング 3 路）','標準','スイッチ'],
  ['2f-sw-stairs-sensor',2,'LDK','3 階への上り口のかってにスイッチ（リビングのスイッチのすぐ下）','標準・変更','スイッチ'],
  ['std-2f-sw-kitchen',2,'パントリー','キッチンのスイッチ（4 つ・エアコンの下・リモコンの並び）','標準・変更','スイッチ'],
  ['std-2f-out-mw-1',2,'LDK','キッチン背面の天板の上のコンセント（北・横向き）','標準','コンセント'],
  ['std-2f-out-mw-2',2,'LDK','キッチン背面の天板の上のコンセント（南・横向き）','標準','コンセント'],
  ['std-2f-out-lan',2,'LDK','テレビ台の裏 コンセント 2 口・テレビ端子・LAN（2 連プレート）','標準・移動','コンセント'],
  ['std-2f-out-kitchen-ne',2,'LDK','ダイニングテーブルの下の床コンセント','標準・移動','床コンセント'],
  ['2f-out-sofa-floor',2,'LDK','ソファの前の床コンセント','追加','床コンセント'],
  ['2f-sw-stairs-sensor-top',2,'階段','1 階から上がった所のかってにスイッチ（新しい壁のキッチン寄り）','標準・変更','スイッチ'],
  ['std-2f-sw-bed',2,'寝室','入口のスイッチ','標準','スイッチ'],
  ['bed-sw-headboard',2,'寝室','枕元のスイッチ（腰壁の上・横向き）','追加','スイッチ'],
  ['std-2f-out-bed-1',2,'寝室','枕側・北の壁のコンセント 2 口（ベッドより低い所）','標準','コンセント'],
  ['2f-out-bed-s',2,'寝室','枕側・南の壁のコンセント 2 口（ベッドより低い所）','標準','コンセント'],
  ['std-2f-out-bed-ne',2,'寝室','東の壁のコンセント 2 口','標準','コンセント'],
  ['std-2f-out-bed-ac',2,'寝室','エアコン用コンセント','標準・移動','コンセント'],
  ['std-2f-sw-wic',2,'WIC','スイッチ','標準','スイッチ'],
  ['std-2f-out-wic',2,'WIC','コンセント 2 口','標準','コンセント'],
  ['2f-sw-toilet-in',2,'トイレ','スイッチ（トイレの中・入って左）','標準・移動','スイッチ'],
  ['std-2f-out-toilet',2,'トイレ','コンセント 2 口・アース付（背面の収納の裏）','標準・移動','コンセント'],
  ['std-2f-sw-storsw',2,'納戸','スイッチ','標準','スイッチ'],
  ['std-2f-out-storsw',2,'納戸','コンセント 2 口','標準','コンセント'],
  ['2f-sw-pantry',2,'パントリー','スイッチ（分電盤の下・可動棚のすぐ手前）','追加','スイッチ'],
  ['std-2f-out-fridge',2,'パントリー','冷蔵庫用コンセント 2 口・アース付','標準・移動','コンセント'],
  ['std-2f-out-stor-n',2,'パントリー','東の壁のコンセント 2 口（ルンバの裏）','標準・移動','コンセント'],
  ['pantry-ac-outlet',2,'パントリー','エアコン用コンセント','追加','コンセント'],
  ['pantry-out-network',2,'パントリー','通信機器用コンセント 2 口（1 つめ）','追加','コンセント'],
  ['pantry-out-network-2',2,'パントリー','通信機器用コンセント 2 口（2 つめ）','追加','コンセント'],
  ['pantry-fiber-outlet',2,'パントリー','光コンセント','追加','その他'],
  ['pantry-lan-outlet',2,'パントリー','LAN 端子 4 口（①〜④）','追加','その他'],
  ['pantry-lan-outlet-2',2,'パントリー','LAN 端子 3 口（⑤〜⑦）','追加','その他'],
  ['std-2f-intercom',2,'パントリー','インターホン 室内親機','標準・変更','リモコン'],
  ['std-2f-kyuto-remote',2,'パントリー','給湯器のリモコン','標準・移動','リモコン'],
  ['std-2f-heatex-remote',2,'パントリー','熱交換器（換気）のリモコン','標準・移動','リモコン'],
  // 3 階
  ['3f-sw-stairs-sensor',3,'階段','下り口のかってにスイッチ（2 階〜3 階）','標準・変更','スイッチ'],
  ['std-3f-sw-hall',3,'ホール','3 階ホールのスイッチ（トイレ前の Wi-Fi ニッチの中）','標準・移動','スイッチ'],
  ['3f-wifi-outlet',3,'ホール','Wi-Fi ニッチの中のコンセント 2 口・LAN 端子','追加','コンセント'],
  ['std-3f-sw-toilet',3,'トイレ','スイッチ（トイレの中・入って左）','標準・移動','スイッチ'],
  ['std-3f-out-toilet',3,'トイレ','コンセント 2 口・アース付（西の壁の北の端）','標準','コンセント'],
  ['std-3f-sw-room1',3,'書斎（南西）','スイッチ','標準','スイッチ'],
  ['std-3f-out-room1',3,'書斎（南西）','南の壁のコンセント 2 口・LAN 付き','標準・移動','コンセント'],
  ['3f-out-room1-e',3,'書斎（南西）','東の壁のコンセント 2 口','追加','コンセント'],
  ['std-3f-out-room1-tv',3,'書斎（南西）','標準のテレビの所のコンセント 2 口（テレビ端子なし）','標準・変更','コンセント'],
  ['std-3f-out-room1-ac',3,'書斎（南西）','エアコン用コンセント','標準・移動','コンセント'],
  ['std-3f-sw-room2',3,'書斎（北東）','スイッチ','標準','スイッチ'],
  ['std-3f-out-room2',3,'書斎（北東）','西の壁のコンセント 2 口・LAN 付き','標準・移動','コンセント'],
  ['3f-out-room2-s',3,'書斎（北東）','南の壁のコンセント 2 口','追加','コンセント'],
  ['std-3f-out-room2-tv',3,'書斎（北東）','東の壁のコンセント 2 口（電子ピアノの裏・テレビ端子なし）','標準・変更','コンセント'],
  ['std-3f-out-room2-ac',3,'書斎（北東）','エアコン用コンセント（下がり壁の横）','標準・移動','コンセント'],
  ['std-3f-sw-room3',3,'子供部屋','スイッチ','標準','スイッチ'],
  ['std-3f-out-room3',3,'子供部屋','コンセント 2 口・LAN 付き','標準','コンセント'],
  ['std-3f-out-room3-tv',3,'子供部屋','標準のテレビの所のコンセント 2 口（テレビ端子なし）','標準・変更','コンセント'],
  ['std-3f-out-room3-ac',3,'子供部屋','エアコン用コンセント','標準・移動','コンセント'],
];
const all = new Map();
plan.floors.forEach((f) => f.furniture.forEach((x) => all.set(x.id, x)));
// 3D にあるのに表にない物を知らせる
const types = ['switch', 'outlet', 'remote-panel', 'floor-outlet', 'lan-outlet', 'fiber-outlet'];
// 表に載せない物（2026-12-23 ユーザー指定: 浴室のリモコン・EV 用・エコキュート用）
const SKIP = ['std-1f-bath-remote', 'std-1f-out-wp', 'std-1f-out-ecocute'];
const listed = new Set([...ROWS.map((r) => r[0]), ...SKIP]);
// 色がまだ分からない物（3D は仮にホワイト）
const ASK = ['std-2f-intercom', 'std-2f-kyuto-remote', 'std-2f-heatex-remote'];
for (const [id, x] of all) if (types.includes(x.type) && !x.inWall && !x.plugIn && !listed.has(id)) console.warn('表にない:', id);
const colorOf = (id) => {
  const x = all.get(id);
  if (!x) throw new Error('ない: ' + id);
  if (x.type === 'floor-outlet') return ['品番の色（DUM7001MH）', 'gy'];
  if (ASK.includes(id)) return ['要確認', 'ask'];
  const c = (x.color || '#f7f7f5').toLowerCase();
  if (c === '#f7f7f5') return [W, 'wh'];
  if (c === '#8f908e') return [G, 'gy'];
  return [B, 'bk'];
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
let n = 0;
const cnt = { [W]: 0, [B]: 0, [G]: 0 };
let body = '';
const noOf = {};
// 追加金額: ホワイト以外のスイッチ・コンセントは 1 つ 3,000 円（スイッチはボタン 1 つごと。2026-12-22 ユーザー指定）
// ホワイトと、給湯器・熱交換器のリモコンは 0 円。かってにスイッチ・床コンセント・インターホンの親機は要確認（2026-12-23 ユーザー指定）
const PRICE = 3000;
const yen = (v) => v.toLocaleString('ja-JP') + ' 円';
let total = 0;
const priceOf = (r, c) => {
  if (!['スイッチ', 'コンセント'].includes(r[5]) || c === W) return 0;
  const k = r[5] === 'スイッチ' ? (all.get(r[0]).count || 1) : 1;
  return PRICE * k;
};
for (const fl of [1, 2, 3]) {
  body += `<h2>${fl} 階</h2><table><tr><th>No.</th><th>部屋</th><th>場所・内容</th><th>種類</th><th>色</th><th>追加金額</th></tr>`;
  for (const r of ROWS.filter((r) => r[1] === fl)) {
    const [c, cls] = colorOf(r[0]);
    if (['スイッチ', 'コンセント'].includes(r[5])) cnt[c]++;
    noOf[r[0]] = n + 1;
    const ask = all.get(r[0]).sensor === true || r[5] === '床コンセント' || r[0] === 'std-2f-intercom';
    const pr = ask ? 0 : priceOf(r, c);
    total += pr;
    const btn = r[5] === 'スイッチ' && pr > PRICE ? `<br><span class="bt">ボタン ${pr / PRICE} つ</span>` : '';
    body += `<tr class="${cls}"><td class="n">${++n}</td><td class="r">${esc(r[2])}</td><td>${esc(r[3])}</td><td class="k">${r[5]}</td><td class="c"><span class="chip ${cls}"></span>${c}</td><td class="y">${ask ? '要確認' : yen(pr) + btn}</td></tr>`;
  }
  body += '</table>';
}
body += `<div class="tot">追加金額の合計 <b>${yen(total)}</b>（ホワイト以外のスイッチ・コンセント 1 つ 3,000 円。スイッチはボタン 1 つごと。かってにスイッチ 4 か所・床コンセント 2 か所・インターホンの親機は要確認で、合計に入れていません）</div>`;

// 写真のページ: 全部の所を階・部屋ごとに（notes/switch-color-images/ に 3D のスクショ）
const PHOTOS = [
  ['1f-stairs-sensor', ['std-1f-sw-stairs']],
  ['1f-stairs-under', ['stairs-under-outlet']],
  ['1f-powder', ['powder-sw-halo']],
  ['1f-bath-sw', ['std-1f-sw-bath']],
  ['1f-wash-sw', ['std-1f-sw-wash']],
  ['2f-stairs-top', ['2f-sw-stairs-sensor-top']],
  ['2f-living3', ['std-2f-sw-toilet', '2f-sw-stairs-sensor']],
  ['2f-kitchen-back', ['std-2f-out-mw-1', 'std-2f-out-mw-2']],
  ['2f-floor-dining', ['std-2f-out-kitchen-ne']],
  ['2f-floor-sofa', ['2f-out-sofa-floor']],
  ['2f-intercom', ['std-2f-intercom']],
  ['2f-toilet-sw', ['2f-sw-toilet-in']],
  ['2f-bed-headboard', ['bed-sw-headboard']],
  ['2f-bed-n', ['std-2f-out-bed-1'], '位置を変更'],
  ['2f-bed-s', ['2f-out-bed-s'], '位置を変更'],
  ['3f-stairs-sensor', ['3f-sw-stairs-sensor']],
  ['3f-room1-sw', ['std-3f-sw-room1']],
];
// ホワイトのままの所は 1 か所 1 枚（w-<id>.jpg）。階・部屋ごとに表の順で並べる
const card = (img, ids, note) => {
  const rs = ids.map((id) => ROWS.find((r) => r[0] === id));
  const [c, cls] = colorOf(ids[0]);
  const lines = rs.map((r) => `<div><b>No.${noOf[r[0]]}</b> ${esc(r[3])}</div>`).join('');
  return `<div class="ph"><img src="switch-color-images/${img}.jpg"><div class="cap"><div class="t"><span class="${cls}"><span class="chip ${cls}"></span>${c}</span>${note ? `<span class="nt">${note}</span>` : ''}</div>${lines}</div></div>`;
};
let photoHtml = '';
const usedPhoto = new Set();
for (const fl of [1, 2, 3]) {
  photoHtml += `<h2 class="pb">写真 ${fl} 階</h2>`;
  const rows = ROWS.filter((r) => r[1] === fl);
  const rooms = [...new Set(rows.map((r) => r[2]))];
  for (const room of rooms) {
    let cards = '';
    for (const r of rows.filter((r) => r[2] === room)) {
      const p = PHOTOS.find((p) => p[1].includes(r[0]));
      if (p) { if (!usedPhoto.has(p[0])) { usedPhoto.add(p[0]); cards += card(...p); } }
      else cards += card('w-' + r[0], [r[0]]);
    }
    photoHtml += `<h3>${esc(room)}</h3><div class="phs">${cards}</div>`;
  }
}
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>スイッチ・コンセント 色分け表</title>
<style>
@page { size: A4 portrait; margin: 12mm 10mm; }
body { font-family: "Yu Gothic", "YuGothic", "Meiryo", sans-serif; font-size: 9.5pt; color: #222; line-height: 1.45; margin: 0; }
h1 { font-size: 15pt; margin: 0 0 4px; }
.sub { color: #555; font-size: 9pt; margin-bottom: 8px; }
h2 { font-size: 12pt; margin: 14px 0 5px; border-left: 5px solid #444; padding-left: 8px; }
table { width: 100%; border-collapse: collapse; }
tr { page-break-inside: avoid; }
th, td { border: 1px solid #999; padding: 3px 5px; vertical-align: top; }
th { background: #eee; text-align: left; white-space: nowrap; }
td.n { text-align: center; width: 2em; }
td.r { width: 7.5em; }
td.k { white-space: nowrap; width: 1%; }
td.c { white-space: nowrap; width: 1%; }
tr.bk td.c, tr.gy td.c, tr.ask td.c { font-weight: bold; }
.chip { display: inline-block; width: 10px; height: 10px; border: 1px solid #666; vertical-align: -1px; margin-right: 4px; }
.chip.bk { background: #1e1e1f; } .chip.gy { background: #8f908e; } .chip.wh { background: #fff; } .chip.ask { display: none; }
ul { margin: 4px 0 0 1.2em; padding: 0; } li { margin: 2px 0; }
h2.pb { page-break-before: always; }
h3 { font-size: 10.5pt; margin: 10px 0 4px; page-break-after: avoid; }
.phs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.ph { border: 1px solid #999; page-break-inside: avoid; font-size: 8.5pt; }
.ph img { width: 100%; aspect-ratio: 684 / 640; object-fit: cover; display: block; }
.cap { padding: 3px 5px; }
.cap .t { font-weight: bold; margin-bottom: 1px; }
.col { margin-left: 6px; } .nt { margin-left: 6px; color: #c33; }
.y { text-align: right; white-space: nowrap; } .bt { font-size: 8pt; color: #666; } .tot { text-align: right; margin: 8px 0 4px; font-size: 10.5pt; }
.box { border: 1px solid #999; padding: 6px 10px; margin-top: 6px; }
</style></head><body>
<h1>スイッチ・コンセント 色分け表</h1>
<div class="sub">2026 年 12 月 20 日の打ち合わせの宿題。3D で置いているスイッチ・コンセント・リモコン類の一覧です（浴室のリモコン・EV 用・エコキュート用のコンセントは除く）。ホワイトは標準（コスモワイド スクエア ホワイト）のままの所です。</div>
<div class="box"><b>確認したいこと</b><ul>
<li>階段のかってにスイッチ（パナソニック WTK18115WK）4 か所はブラックにします。</li>
<li>浴室のスイッチ（1 階 No.13）は、照明と換気乾燥暖房機の 2 つのボタンで表に入れています。換気乾燥暖房機は、壁のスイッチではなく専用のスイッチ（操作パネル）で操作するものでしょうか。その場合、浴室のスイッチと換気乾燥暖房機のスイッチは、それぞれどこに付くか教えてください。</li>
<li>お願い: 2 階のかってにスイッチ 2 か所（1 階から上がった所・3 階への上り口）は、3 階への上り口のかってにスイッチを基準に、高さをそろえてください。</li>
<li>お願い: 洗面脱衣室の洗面台（AICA スマートサニタリーU）の下の棚を FL+350 にします（カウンターは 800 にしていただいたもの）。そのため、棚の上のコンセント 2 か所（1 階 No.17・18）は、電気図の FL+400 から 50 上げて中心 FL+450 にしてください。</li>
<li>お願い: パントリーの、キッチンのスイッチ（4 つ）とパントリーのダウンライトのスイッチの場所を入れ替えてください。キッチンのスイッチはエアコンの下のリモコンの並びに、パントリーのスイッチは分電盤の下（可動棚のすぐ手前、中心 FL+1360）にお願いします。</li>
<li>インターホンの色: 玄関の子機と、室内の親機（2 階 No.${noOf['std-2f-intercom']}）は、それぞれ何色になりますか。色の組み合わせは選べますか。</li>
<li>インターホンの機種: こちらからは Nasta Interphone2（KS-ND02A）でお願いしていましたが、12/20 の仕様書では Nasta Interphone（KS-DP01U-BK）になっています。機種が変わっている理由を教えてください。</li>
</ul></div>
${body}
${photoHtml}
<div class="sub">写真は 3D の画面です。オレンジの丸の所。色は画面と実物で違って見えます。見やすくするため、家具を消して撮った写真があります。</div>
<h2>まとめ</h2><ul>
<li>ホワイト（標準のまま）${cnt[W]} か所、ブラック ${cnt[B]} か所、グレー ${cnt[G]} か所（スイッチとコンセントだけ。床コンセント・リモコン類・光コンセント・LAN 端子は除く）</li>
<li>インターホン（室内親機）・給湯器・熱交換器のリモコンの色は要確認。S プレートはなし。</li>
</ul></body></html>`;
fs.writeFileSync('notes/スイッチ・コンセント色分け表.html', html);
console.log('rows', n, cnt);

// スマホで色を選ぶページ（Artifact・db に選んだ色を保存）→ dist-docs/switch-colors-pick.html
{
  const items = [];
  for (const r of ROWS) {
    const [c] = colorOf(r[0]);
    const fixed = r[5] === '床コンセント' || ASK.includes(r[0]);
    const M = { [W]: '標準 ホワイト（コスモワイド）', [G]: 'アドバンス マットグレー', [B]: 'アドバンス マットブラック' };
    items.push({ id: r[0], f: r[1], room: r[2], what: r[3], kind: r[5], cat: r[4], def: fixed ? null : M[c], fixed: fixed ? c : null });
  }
  const data = JSON.stringify(items).replace(/</g, '\\u003c');
  const page = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>スイッチ・コンセント 色分け</title>
<meta name="claude:search" content="家のスイッチとコンセントの色を、場所ごとにドロップダウンでホワイト・グレー・ブラックから選ぶ一覧。階ごとにまとまっていて、選んだ色の数とブラックの概算金額が上に出る。">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f4f2,#141516);--card:light-dark(#fff,#1f2022);--ink:light-dark(#1a1b1c,#ececea);--sub:light-dark(#666,#a5a6a8);--line:light-dark(#ddd,#333)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 "Hiragino Sans","Yu Gothic",sans-serif;overflow-x:clip}
header{position:sticky;top:0;z-index:2;background:#1e1e1f;color:#fff;padding:12px 16px}
h1{font-size:20px;margin:0 0 6px;line-height:1.2}
.sum{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14px}
.sum b{font-size:17px}
.st{font-size:12px;opacity:.75;margin-top:4px}
main{max-width:760px;margin:0 auto;padding:8px 12px 40px}
h2{font-size:18px;margin:18px 4px 8px}
.row{display:grid;grid-template-columns:2em minmax(0,1fr) 10.5em;gap:8px;align-items:center;background:var(--card);border:1px solid var(--line);border-left:8px solid #fff;border-radius:8px;padding:8px 10px;margin:6px 0}
.row.k-b{border-left-color:#1e1e1f}.row.k-g{border-left-color:#7d7e7c}.row.k-w{border-left-color:#e6e6e3}.row.k-be{border-left-color:#e6d9b8}.row.k-s{border-left-color:#c9cccf}
.n{color:var(--sub);font-size:13px;text-align:center}
.room{font-size:13px;color:var(--sub)}
.what{font-size:15px}
.tag{font-size:12px;color:var(--sub)}
select{font:16px inherit;width:100%;min-height:44px;border-radius:6px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:0 6px}
.fx{font-size:13px;color:var(--sub)}
.chg{outline:2px solid #e8a23a;outline-offset:-2px}
</style></head><body>
<header><h1>スイッチ・コンセント 色分け</h1>
<div class="sum" id="sum"></div><div class="st" id="st">読み込み中…</div></header>
<main id="list"></main>
<script>
{
const ITEMS=${data};
const OPTS=['標準 ホワイト（コスモワイド）','アドバンス マットホワイト','アドバンス マットベージュ','アドバンス マットグレー','アドバンス マットブラック','アドバンス シルバー'];
const CLS={'標準 ホワイト（コスモワイド）':'w','アドバンス マットホワイト':'w','アドバンス マットベージュ':'be','アドバンス マットグレー':'g','アドバンス マットブラック':'b','アドバンス シルバー':'s'};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const pick={};
let db=null;
const list=document.getElementById('list'),sum=document.getElementById('sum'),st=document.getElementById('st');
let n=0,html='';
for(const f of [1,2,3]){
  html+='<h2>'+f+' 階</h2>';
  for(const it of ITEMS.filter(i=>i.f===f)){
    n++;
    const ctl=it.fixed?'<div class="fx">'+esc(it.fixed)+'</div>':'<select id="c-'+esc(it.id)+'" data-id="'+esc(it.id)+'" aria-label="色">'+OPTS.map(o=>'<option>'+o+'</option>').join('')+'</select>';
    html+='<div class="row" id="r-'+esc(it.id)+'"><div class="n">'+n+'</div><div><div class="room">'+esc(it.room)+'・'+esc(it.kind)+'</div><div class="what">'+esc(it.what)+'</div></div>'+ctl+'</div>';
  }
}
list.innerHTML=html;
const cur=it=>pick[it.id]||it.def;
function paint(){
  const c={};let adv=0;
  for(const it of ITEMS){
    if(it.fixed)continue;
    const v=cur(it),s=document.getElementById('c-'+it.id),r=document.getElementById('r-'+it.id);
    if(s&&s.value!==v)s.value=v;
    r.className='row k-'+CLS[v]+(v!==it.def?' chg':'');
    if(it.kind==='スイッチ'||it.kind==='コンセント'){c[v]=(c[v]||0)+1;if(v.startsWith('アドバンス'))adv++;}
  }
  sum.innerHTML=OPTS.filter(o=>c[o]).map(o=>'<span>'+o.replace('アドバンス ','')+' <b>'+c[o]+'</b></span>').join('')+'<span>アドバンス 計 <b>'+adv+'</b>（× 3,000 円 ＝ 約 '+(adv*3000).toLocaleString()+' 円）</span>';
}
paint();
list.addEventListener('change',async e=>{
  const s=e.target.closest('select');if(!s)return;
  const id=s.dataset.id;pick[id]=s.value;paint();
  if(!db){st.textContent='保存できません（この画面だけの変更です）';return;}
  st.textContent='保存中…';
  try{await db.doc('choices/'+id).set({color:s.value,at:Date.now()});st.textContent='保存しました';}
  catch(err){st.textContent='保存できませんでした';}
});
(async()=>{
  const t=setTimeout(()=>{st.textContent='保存先につながりません（選んでもこの画面だけです）'},10000);
  try{
    db=await window.claude?.use?.('db');
    if(!db){clearTimeout(t);st.textContent='保存先につながりません（選んでもこの画面だけです）';return;}
    db.collection('choices').onSnapshot(q=>{
      clearTimeout(t);
      for(const d of q.docs){const v=d.data().color;if(OPTS.includes(v))pick[d.id]=v;}
      paint();st.textContent='選ぶとすぐ保存されます。色の数は床コンセント・EV 用・リモコン類を除いた数。オレンジの枠は最初の色から変えた所。色は仕様書 p.14 のアドバンススイッチの色見本（1 つ 3,000 円はブラックで聞いた金額）';
    },()=>{clearTimeout(t);st.textContent='読み込めませんでした';});
  }catch(e){clearTimeout(t);st.textContent='保存先につながりません';}
})();
}
</script></body></html>`;
  fs.mkdirSync('dist-docs', { recursive: true });
  fs.writeFileSync('dist-docs/switch-colors-pick.html', page);
  console.log('page ok');
}
