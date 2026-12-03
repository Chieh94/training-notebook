// The Chinese caption is also the t() key, like the rest of the interface.
const benchPressFrames = [
  ['雙腳踩穩，伸臂持槓在肩上方', 'Plant your feet and hold the bar over your shoulders with straight arms', '両足を床につけ、腕を伸ばしてバーを肩の真上で持つ'],
  ['上臂向腳側約 45°，屈肘下放', 'Angle your upper arms about 45° toward your feet and bend your elbows to lower the bar', '上腕を足側へ約45°傾け、肘を曲げてバーを下ろす'],
  ['槓輕觸胸，雙腕在肘正上方', 'Touch the bar lightly to your chest with your wrists directly above your elbows', 'バーを胸に軽く触れさせ、手首を肘の真上に保つ'],
];

const figures = [
  ['低背槓深蹲', 'low-bar-squat', [
    ['站直，槓架在後肩', 'Stand tall with the bar across your rear shoulders', 'バーを肩の後ろに担ぎ、まっすぐ立つ'],
    ['髖、膝一起彎曲', 'Bend your hips and knees together', '股関節と膝を同時に曲げる'],
    ['髖略低於膝，槓仍在後肩', 'Lower your hips just below your knees, keeping the bar on your rear shoulders', '股関節を膝より少し低くし、バーは肩の後ろに保つ'],
  ]],
  ['羅馬尼亞硬舉', 'romanian-deadlift', [
    ['大腿前持槓，空心圈標出起始髖位', 'Hold the bar in front of your thighs. The open circle marks your starting hip position', 'バーを太ももの前で持つ。白抜きの丸は開始時の股関節の位置'],
    ['小腿固定，髖向後移，槓貼大腿', 'Keep your shins still and move your hips back with the bar close to your thighs', 'すねを動かさず、お尻を後ろに引き、バーを太ももに沿わせる'],
    ['髖後送至可控終點，槓停在膝下', 'Move your hips back as far as you can control, with the bar just below your knees', '姿勢を保てる範囲でお尻を後ろに引き、バーを膝下で止める'],
  ]],
  ['啞鈴保加利亞分腿蹲', 'db-bulgarian-split-squat', [
    ['後腳背擱椅，雙手提鈴', 'Rest the top of your rear foot on the bench, holding a dumbbell in each hand', '後ろ足の甲をベンチに乗せ、両手にダンベルを持つ'],
    ['前膝彎曲，後膝下降', 'Bend your front knee and lower your back knee', '前膝を曲げ、後ろの膝を下げる'],
    ['前大腿接近水平', 'Lower until your front thigh is nearly level', '前脚の太ももが水平に近づくまで下げる'],
  ]],
  ['懸垂屈膝抬腿', 'hanging-knee-raise', [
    ['雙手握槓，伸臂懸吊', 'Grip the bar with both hands and hang with straight arms', '両手でバーを握り、腕を伸ばしてぶら下がる'],
    ['屈膝，大腿抬到水平', 'Bend your knees and raise your thighs until level', '膝を曲げ、太ももを水平まで上げる'],
    ['骨盆上捲，雙膝靠向胸口', 'Curl your pelvis up and bring both knees toward your chest', '骨盤を巻き上げ、両膝を胸に近づける'],
  ]],
  ['槓鈴臥推', 'bench-press', benchPressFrames],
  ['引體向上', 'pull-up', [
    ['雙手握槓，伸臂懸吊', 'Grip the bar with both hands and hang with straight arms', '両手でバーを握り、腕を伸ばしてぶら下がる'],
    ['屈肘向下拉，胸口靠近槓', 'Bend your elbows and pull them down to bring your chest toward the bar', '肘を曲げて下に引き、胸をバーに近づける'],
    ['下巴高過橫槓', 'Bring your chin above the bar', 'あごがバーを越えるまで上がる'],
  ]],
  ['上斜啞鈴臥推', 'incline-db-press', [
    ['背靠斜椅，雙鈴在肩上方', 'Rest your back on the incline bench with both dumbbells above your shoulders', 'インクラインベンチに背をつけ、両方のダンベルを肩の真上に構える'],
    ['雙肘彎曲，分向兩側下放', 'Bend both elbows and lower the dumbbells out to the sides', '両肘を曲げ、ダンベルを左右に開きながら下ろす'],
    ['雙鈴降到上胸兩側', 'Lower the dumbbells to either side of your upper chest', 'ダンベルを胸の上部の両脇まで下ろす'],
  ]],
  ['胸靠划船', 'chest-supported-row', [
    ['胸貼斜椅，雙臂垂直伸長', 'Rest your chest on the incline bench with your arms hanging straight down', '傾斜ベンチに胸をつけ、両腕を真下に伸ばす'],
    ['肘沿身側向後拉起雙鈴', 'Draw your elbows back along your sides to lift the dumbbells', '体側に沿って肘を後ろに引き、ダンベルを持ち上げる'],
    ['胸仍貼椅，雙鈴收至腰側', 'Keep your chest on the bench and pull the dumbbells to your waist', '胸をベンチにつけたまま、ダンベルを腰の両脇まで引く'],
  ]],
  ['硬舉', 'deadlift', [
    ['雙腳略寬於肩，雙手在腿外握槓', 'Stand with your feet just wider than shoulder width and grip the bar outside your legs', '足を肩幅より少し広く開き、脚の外側でバーを握る'],
    ['槓貼腿上升，剛過膝', 'Raise the bar close to your legs until it just clears your knees', 'バーを脚に沿わせ、膝を少し越えるまで引き上げる'],
    ['站直，髖膝伸展', 'Stand tall with your hips and knees extended', '股関節と膝を伸ばし、まっすぐ立つ'],
  ]],
  ['安德森前蹲', 'anderson-front-squat', [
    ['全蹲就位，髖低於膝，槓軸坐在保護桿上', 'Start in a full squat, hips below knees, with the bar resting on the safety pins', '股関節が膝より低いフルスクワットの姿勢で、バーをセーフティバーに載せる'],
    ['肩前托槓起身，槓軸離架', 'Stand up with the bar on the front of your shoulders to lift it off the pins', 'バーを肩の前で支え、立ち上がりながらセーフティバーから浮かせる'],
    ['髖膝伸直，槓仍在肩前', 'Straighten your hips and knees, keeping the bar on the front of your shoulders', '股関節と膝を伸ばし、バーを肩の前に保つ'],
  ]],
  ['腿彎舉', 'leg-curl', [
    ['俯臥伸腿，滾墊靠在小腿下端', 'Lie face down with straight legs and the roller against your lower calves', 'うつ伏せで脚を伸ばし、ふくらはぎの下部にローラーパッドを当てる'],
    ['屈膝，擺臂隨滾墊轉動', 'Bend your knees so the lever arm turns with the roller', '膝を曲げると、ローラーパッドと一緒にレバーが回る'],
    ['腳跟拉向臀部，大腿留在墊上', 'Draw your heels toward your glutes, keeping your thighs on the pad', '太ももをパッドにつけたまま、かかとをお尻に近づける'],
  ]],
  ['單側農夫走路', 'single-arm-farmer-carry', [
    ['右手提鈴，左掌輕放左側腹部', 'Carry the dumbbell in your right hand and rest your left palm lightly on your left side', '右手でダンベルを持ち、左手のひらを左の脇腹に軽く当てる'],
    ['左手留在側腹，右腳往前', 'Keep your left hand on your side and step forward with your right foot', '左手を脇腹に当てたまま、右足を前に出す'],
    ['右腳落在前，軀幹保持直立', 'Plant your right foot in front, keeping your torso upright', '右足を前に着き、上体をまっすぐに保つ'],
  ]],
  ['槓鈴站姿肩推', 'standing-press', [
    ['槓在鎖骨前，雙肘朝前', 'Hold the bar in front of your collarbones with your elbows pointing forward', '鎖骨の前でバーを持ち、両肘を前に向ける'],
    ['雙肘朝前，頭稍後讓槓越過額頭', 'Keep your elbows forward and move your head slightly back so the bar clears your forehead', '両肘を前に向けたまま頭を少し引き、バーを額の前に通す'],
    ['頭回正，在頭頂伸直雙臂', 'Bring your head back to neutral and straighten both arms overhead', '頭を元の位置に戻し、頭上で両腕を伸ばす'],
  ]],
  ['單手屈肘壺鈴行走', 'single-arm-kb-rack-carry', [
    ['壺底朝天，上臂前平舉、前臂朝上', 'Hold the kettlebell bottom-up with your upper arm level in front and your forearm vertical', 'ケトルベルの底を上に向け、上腕を前方へ水平に、前腕を垂直に構える'],
    ['左手輕放左腹，右腳抬起向前', 'Rest your left hand lightly on your left side and lift your right foot to step forward', '左手を左の脇腹に軽く当て、右足を持ち上げて前に出す'],
    ['右腳落在前，壺身維持在拳頭正上方', 'Plant your right foot in front, keeping the bell directly above your fist', '右足を前に着き、ケトルベル本体を拳の真上に保つ'],
  ]],
  ['上斜槓鈴臥推', 'incline-barbell-press', [
    ['頭背靠上斜椅，伸臂持槓', 'Rest your head and back on the incline bench and hold the bar with straight arms', 'インクラインベンチに頭と背中をつけ、腕を伸ばしてバーを持つ'],
    ['屈肘將槓降向上胸', 'Bend your elbows and lower the bar toward your upper chest', '肘を曲げ、バーを胸の上部に向けて下ろす'],
    ['槓輕觸上胸，前臂朝上', 'Touch the bar lightly to your upper chest with your forearms pointing up', 'バーを胸の上部に軽く触れさせ、前腕を上に向ける'],
  ]],
  ['暫停臥推', 'bench-press', [
    benchPressFrames[0], benchPressFrames[1],
    ['槓輕觸胸並停住約 1 秒，再推起', 'Touch the bar lightly to your chest, pause for about one second, then press it up', 'バーを胸に軽く触れさせ、約1秒止めてから押し上げる'],
  ]],
  ['地板臥推', 'barbell-floor-press', [
    ['仰臥地墊，屈膝踩穩持槓', 'Lie on your back on the mat with your knees bent and feet planted, holding the bar', 'マットにあおむけになり、膝を曲げて両足を床につけ、バーを持つ'],
    ['屈肘下放，上臂接近地墊', 'Bend your elbows and lower the bar until your upper arms approach the mat', '肘を曲げてバーを下ろし、上腕をマットに近づける'],
    ['上臂輕貼地，槓停在胸上方', 'Let your upper arms touch the floor lightly and stop the bar above your chest', '上腕を床に軽くつけ、バーを胸の上方で止める'],
  ]],
  ['下斜槓鈴臥推', 'decline-barbell-press', [
    ['雙腳勾穩滾墊，頭低臀高', 'Hook your feet securely around the rollers with your head lower than your hips', '両足をローラーパッドにしっかり掛け、頭をお尻より低くする'],
    ['屈肘下放，槓移向胸下緣', 'Bend your elbows and lower the bar toward the lower edge of your chest', '肘を曲げ、バーを胸の下縁に向けて下ろす'],
    ['槓輕觸下胸，腳踝仍固定', 'Touch the bar lightly to your lower chest, keeping your ankles anchored', '足首を固定したまま、バーを胸の下部に軽く触れさせる'],
  ]],
  ['啞鈴臥推', 'dumbbell-bench-press', [
    ['仰臥平椅，雙腳踩地，雙鈴在肩上方', 'Lie on a flat bench with your feet on the floor and a dumbbell above each shoulder', 'フラットベンチにあおむけになり、両足を床につけ、ダンベルをそれぞれの肩の上に構える'],
    ['屈肘，雙鈴分向胸口兩側', 'Bend your elbows and lower the dumbbells to either side of your chest', '肘を曲げ、ダンベルを左右に開きながら胸の両脇へ下ろす'],
    ['雙鈴在胸側，手腕在肘正上方', 'Hold the dumbbells beside your chest with your wrists directly above your elbows', 'ダンベルを胸の両脇で持ち、手首を肘の真上に保つ'],
  ]],
  ['啞鈴飛鳥', 'dumbbell-fly', [
    ['仰臥平椅，掌心相對，雙鈴在胸上方', 'Lie on a flat bench with the dumbbells above your chest and your palms facing each other', 'フラットベンチにあおむけになり、手のひらを向かい合わせてダンベルを胸の上に構える'],
    ['雙肘維持微彎，沿弧線向兩側打開', 'Keep a slight bend in your elbows and open your arms out to the sides in an arc', '両肘を軽く曲げたまま、弧を描くように腕を左右に開く'],
    ['雙臂張寬，雙鈴分居椅子兩側', 'Open your arms wide with one dumbbell on each side of the bench', '両腕を広げ、ダンベルをベンチの左右に持つ'],
  ]],
  ['雙槓撐體（胸）', 'chest-dip', [
    ['雙手撐住平行槓，屈膝懸空', 'Support yourself on the parallel bars with your knees bent and feet off the floor', '平行棒に両手をついて体を支え、膝を曲げて足を床から浮かせる'],
    ['胸口前傾，屈肘下降', 'Lean your chest forward and bend your elbows to lower yourself', '上体を前に傾け、肘を曲げて体を下ろす'],
    ['上臂接近水平，肩在握點前方', 'Lower until your upper arms are nearly level and your shoulders are in front of your hands', '上腕が水平に近づくまで下ろし、肩を握り位置より前に保つ'],
  ]],
  ['伏地挺身', 'push-up', [
    ['雙掌與腳尖撐地，頭、髖、腳踝成一直線', 'Support yourself on your palms and toes with your head, hips and ankles in a straight line', '両手のひらとつま先で体を支え、頭から腰、足首までを一直線にする'],
    ['屈肘，讓胸口與髖一起下降', 'Bend your elbows and lower your chest and hips together', '肘を曲げ、胸と腰を一緒に下ろす'],
    ['胸口接近地面，膝蓋仍離地', 'Bring your chest close to the floor, keeping your knees off it', '両膝を浮かせたまま、胸を床に近づける'],
  ]],
  ['史密斯上斜臥推', 'smith-incline-press', [
    ['背靠上斜椅，伸臂握住導軌槓', 'Rest your back on the incline bench and hold the Smith machine bar with straight arms', 'インクラインベンチに背中をつけ、腕を伸ばしてスミスマシンのバーを握る'],
    ['屈肘，槓套沿兩側導軌下降', 'Bend your elbows so the bar sleeves slide down both guide rails', '肘を曲げ、バー両端のスリーブをガイドレールに沿って下ろす'],
    ['槓到上胸，兩端槓套仍扣在導軌上', 'Lower the bar to your upper chest with both sleeves still engaged on the guide rails', 'バーを胸の上部まで下ろし、両端のスリーブはガイドレールに沿ったままにする'],
  ]],
  ['機械坐姿推胸', 'seated-machine-chest-press', [
    ['背靠椅墊，屈肘握住胸旁把手', 'Rest your back against the pad and bend your elbows to grip the handles beside your chest', '背中をパッドにつけ、肘を曲げて胸の横のハンドルを握る'],
    ['胸前向前推，把手帶動兩側推臂', 'Press forward from your chest so the handles move both machine arms', '胸の前からハンドルを押し出し、マシンの両側のアームを動かす'],
    ['手臂向前伸長，背仍貼椅墊', 'Extend your arms forward, keeping your back against the pad', '背中をパッドにつけたまま、腕を前に伸ばす'],
  ]],
  ['蝴蝶機夾胸', 'pec-deck-fly', [
    ['背靠椅墊，雙肘向兩側打開，前臂靠墊', 'Rest your back against the seat pad, open your elbows out to the sides and rest your forearms against the pads', '背もたれに背中をつけ、両肘を左右に開き、前腕をパッドに当てる'],
    ['維持屈肘，帶動兩側軟墊向前合攏', 'Keep your elbows bent and bring the two pads together in front of you', '肘を曲げたまま、左右のパッドを前で閉じる'],
    ['雙前臂豎直，在胸前靠近', 'Bring your forearms close together in front of your chest, keeping them upright', '両前腕を立てたまま、胸の前で互いに近づける'],
  ]],
  ['滑輪夾胸（高到低）', 'high-to-low-cable-fly', [
    ['握高滑輪把手，前後站穩，雙臂張開', 'Grip the high pulley handles, plant your feet in a staggered stance and open your arms', '高い位置のプーリーのハンドルを握り、足を前後に開いて踏ん張り、両腕を広げる'],
    ['肘微彎，雙手由外向前下方畫弧', 'With your elbows slightly bent, sweep your hands from the sides forward and down in an arc', '肘を軽く曲げ、両手で外側から斜め前下方へ弧を描く'],
    ['把手在腹前靠近，鋼索斜向兩側高處', 'Bring the handles close together in front of your abdomen, with the cables angling up and out to the sides', 'ハンドルをお腹の前で近づけ、ケーブルはそこから左右斜め上に伸びる'],
  ]],
  ['低滑輪上胸夾胸', 'low-to-high-cable-fly', [
    ['握低滑輪把手，雙手在髖旁略向外', 'Grip the low pulley handles with your hands just outside your hips', '低い位置のプーリーのハンドルを握り、両手を腰の少し外側に構える'],
    ['肘微彎，雙手由下向前上方畫弧', 'With your elbows slightly bent, sweep your hands forward and up in an arc', '肘を軽く曲げ、両手で下から斜め前上方へ弧を描く'],
    ['把手在上胸前靠近，鋼索連到兩側低處', 'Bring the handles close together in front of your upper chest, with the cables running down to either side', '胸の上部の前でハンドルを近づけ、ケーブルはそこから左右の低い位置につながる'],
  ]],
];

const byName = new Map();
export const figureStrings = {};
for (const [name, slug, frames] of figures) {
  byName.set(name, { slug, captions: frames.map(([chinese]) => chinese) });
  for (const [chinese, english, japanese] of frames) {
    figureStrings[chinese] = [english, japanese];
  }
}

export const exerciseFigureNames = Object.freeze([...byName.keys()]);

export function exerciseFigure(name) {
  return byName.get(name);
}
