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
  ['反手引體向上', 'chin-up', [
    ['雙手約與肩同寬，掌心朝自己握槓懸吊', 'Hang from the bar with your hands about shoulder-width apart and your palms facing you', '手幅を肩幅ほどにして、手のひらを自分に向けてバーにぶら下がる'],
    ['雙肘朝下拉，讓身體向上升', 'Pull both elbows down to lift your body', '両肘を下に引いて体を引き上げる'],
    ['下巴越過槓，雙肘收在身側', 'Bring your chin above the bar with your elbows tucked by your sides', 'あごがバーを越えるまで上がり、両肘を体の横に引き寄せる'],
  ]],
  ['反向划船', 'inverted-row', [
    ['躺在低槓下方，伸臂握槓，雙腳跟著地', 'Lie under a low bar and grip it with straight arms and both heels on the floor', '低いバーの下にあおむけになり、両腕を伸ばしてバーを握り、両かかとを床につける'],
    ['雙肘往後拉，胸與髖一起向上', 'Draw both elbows back to raise your chest and hips together', '両肘を後ろに引き、胸と腰を一緒に引き上げる'],
    ['下胸靠近低槓，頭、髖與腳踝仍成一直線', 'Bring your lower chest close to the bar, keeping your head, hips and ankles in a straight line', '頭から腰、足首までを一直線に保ち、胸の下部をバーに近づける'],
  ]],
  ['槓鈴划船', 'barbell-row', [
    ['屈髖俯身，雙臂伸長持槓', 'Hinge forward at the hips and hold the bar with straight arms', '股関節から上体を前に倒し、両腕を伸ばしてバーを持つ'],
    ['軀幹維持前傾，向後拉肘', 'Keep your torso inclined and pull your elbows back', '上体を前傾させたまま、両肘を後ろに引く'],
    ['槓貼近上腹，雙肘收向身後', 'Bring the bar close to your upper abdomen with your elbows drawn behind you', 'バーをお腹の上部に引き寄せ、両肘を体の後ろに引く'],
  ]],
  ['潘德雷划船', 'pendlay-row', [
    ['背接近水平，伸臂握住地上的槓', 'Keep your back nearly horizontal and reach down to grip the bar on the floor', '背中を床とほぼ平行にし、両腕を伸ばして床のバーを握る'],
    ['維持背部角度，將槓拉離地面', 'Keep your back at the same angle and pull the bar off the floor', '背中の角度を保ったまま、床からバーを引き上げる'],
    ['槓拉至下胸，放回地面再做下一次', 'Pull the bar to your lower chest, then set it back on the floor before the next rep', 'バーを胸の下部まで引き、床に戻してから次の反復に入る'],
  ]],
  ['T 槓划船', 't-bar-row', [
    ['跨站槓身兩側，俯身握住平行把手', 'Stand astride the bar, lean forward and grip the parallel handles', 'バーをまたいで立ち、上体を前に倒して平行なハンドルを握る'],
    ['屈肘向後拉，掛片端繞固定端上升', 'Bend your elbows and pull them back so the loaded end arcs up around the fixed end', '肘を曲げて後ろに引き、固定端を支点にプレート側を弧を描くように引き上げる'],
    ['把手靠近腹部，掛片端抬起', 'Bring the handles close to your abdomen with the loaded end raised', 'プレート側を持ち上げ、ハンドルをお腹に引き寄せる'],
  ]],
  ['架上拉', 'rack-pull', [
    ['槓在膝下的保護桿上，伸臂握槓', 'Grip the bar with straight arms as it rests on the safety bars below knee height', '膝より低い位置のセーフティーバーに載せたバーベルを、両腕を伸ばして握る'],
    ['腳踩地，伸髖伸膝把槓拉離架', 'Press your feet into the floor and extend your hips and knees to lift the bar off the rack', '両足で床を押し、股関節と膝を伸ばしてバーをラックから持ち上げる'],
    ['站直持槓在大腿前，雙臂伸長', 'Stand upright with your arms straight and the bar in front of your thighs', 'まっすぐに立ち、両腕を伸ばしたまま太ももの前でバーを持つ'],
  ]],
  ['單手啞鈴划船', 'one-arm-dumbbell-row', [
    ['左手與左膝撐椅，右手在肩下提鈴', 'Support yourself on the bench with your left hand and knee, holding the dumbbell below your right shoulder', '左手と左膝をベンチにつき、右手でダンベルを右肩の真下に持つ'],
    ['將右肘沿身側向髖部拉', 'Draw your right elbow along your side toward your hip', '右肘を体の側面に沿って腰の方へ引く'],
    ['啞鈴到腰側，左手與左膝仍撐椅', 'Bring the dumbbell beside your waist, keeping your left hand and knee on the bench', '左手と左膝をベンチにつけたまま、ダンベルを腰の横まで引く'],
  ]],
  ['滑輪下拉', 'lat-pulldown', [
    ['面向滑輪坐穩，握距略寬於肩', 'Sit facing the pulley and grip the bar slightly wider than shoulder width', 'プーリーに正対して安定した姿勢で座り、肩幅より少し広めにバーを握る'],
    ['雙肘同步往下拉，槓經過頭部前方', 'Pull both elbows down together so the bar passes in front of your head', '両肘を同時に引き下げ、バーを頭の前に通す'],
    ['槓到上胸前，兩肘落在身體兩側', 'Bring the bar in front of your upper chest with your elbows down by your sides', 'バーを胸の上部の前まで下ろし、両肘を体の両脇に引き下げる'],
  ]],
  ['窄握滑輪下拉', 'close-grip-lat-pulldown', [
    ['坐穩，掌心相對握住頭上窄把', 'Sit securely and grip the narrow overhead handle with your palms facing each other', '安定した姿勢で座り、手のひらを向かい合わせて頭上の幅の狭いハンドルを握る'],
    ['兩肘朝下，窄把從面前下降', 'Draw both elbows down as the narrow handle descends in front of your face', '両肘を下に引き、幅の狭いハンドルを顔の前に下ろす'],
    ['窄把收至上胸前，雙肘貼近肋側', 'Pull the narrow handle in front of your upper chest with your elbows close to your ribs', 'ハンドルを胸の上部の前まで引き下ろし、両肘を肋骨に近づける'],
  ]],
  ['單手滑輪下拉', 'single-arm-lat-pulldown', [
    ['右膝跪地，右手向上握住單把', 'Kneel on your right knee and reach up with your right hand to grip the handle', '右膝を床につき、右手を上に伸ばして片手用のハンドルを握る'],
    ['左手扶住前腿，右肘向下拉', 'Rest your left hand on your front leg and draw your right elbow down', '前に出した脚に左手を添え、右肘を下に引く'],
    ['右肘收在肋旁，把手落在右肩前', 'Tuck your right elbow beside your ribs with the handle in front of your right shoulder', '右肘を肋骨の横に引き寄せ、ハンドルを右肩の前まで下ろす'],
  ]],
  ['坐姿滑輪划船', 'seated-cable-row', [
    ['雙腳抵穩踏板，雙臂向前握把', 'Brace both feet against the footplates and reach forward to grip the handle', '両足をフットプレートにしっかり当て、両腕を前に伸ばしてハンドルを握る'],
    ['雙肘沿身側向後，握把靠近腹部', 'Draw your elbows back along your sides and bring the handle toward your abdomen', '両肘を体の側面に沿って後ろに引き、ハンドルをお腹に近づける'],
    ['握把收到上腹前，軀幹仍直立', 'Pull the handle in front of your upper abdomen, keeping your torso upright', '上体を立てたまま、ハンドルをお腹の上部の前まで引く'],
  ]],
  ['機械划船', 'machine-row', [
    ['胸靠墊坐穩，伸臂握住兩側把手', 'Sit with your chest against the pad and extend your arms to grip the handles on either side', '胸をパッドにつけて安定した姿勢で座り、両腕を伸ばして左右のハンドルを握る'],
    ['屈肘後拉，兩側機械臂轉動', 'Bend your elbows and pull back so both machine arms pivot', '肘を曲げて後ろに引き、左右のマシンアームを回転させる'],
    ['把手收至肋旁，胸仍靠墊', 'Draw the handles beside your ribs, keeping your chest against the pad', '胸をパッドにつけたまま、ハンドルを肋骨の横まで引く'],
  ]],
  ['直臂滑輪下壓', 'straight-arm-pulldown', [
    ['微屈髖向前傾，雙臂伸向高滑輪', 'Hinge slightly at the hips and reach both arms toward the high pulley', '股関節から上体を少し前に傾け、両腕を高い位置のプーリーに向けて伸ばす'],
    ['維持肘微彎，長槓向下畫弧', 'Keep a slight bend in your elbows and sweep the long bar down in an arc', '肘を軽く曲げたまま、弧を描くように長いバーを引き下ろす'],
    ['長槓降到大腿前，軀幹維持前傾', 'Lower the long bar in front of your thighs, keeping your torso inclined', '上体を前傾させたまま、長いバーを太ももの前まで下ろす'],
  ]],
  ['反向划船（正手）', 'inverted-row-overhand', [
    ['手背朝自己握低槓，伸臂、腳跟著地', 'Grip the low bar with the backs of your hands facing you, arms straight and heels on the floor', '手の甲を自分に向けて低いバーを握り、両腕を伸ばしてかかとを床につける'],
    ['屈肘把胸口拉向槓，髖部一起升高', 'Bend your elbows to pull your chest toward the bar, raising your hips with it', '肘を曲げて胸をバーに引き寄せ、腰も一緒に引き上げる'],
    ['下胸靠近槓，維持正握與身體直線', 'Bring your lower chest close to the bar, keeping your overhand grip and your body straight', '順手の握りと体の一直線の姿勢を保ち、胸の下部をバーに近づける'],
  ]],
  ['反向划船（反手）', 'inverted-row-underhand', [
    ['掌心朝自己反握低槓，雙腳跟著地', 'Grip the low bar with your palms facing you and both heels on the floor', '手のひらを自分に向けて低いバーを逆手で握り、両かかとを床につける'],
    ['讓雙肘沿身側拉，身體一起升高', 'Draw both elbows back along your sides, lifting your body as one unit', '両肘を体の側面に沿って引き、体全体を一緒に引き上げる'],
    ['下胸靠近槓，雙肘靠近肋側', 'Bring your lower chest close to the bar with your elbows near your ribs', '胸の下部をバーに近づけ、両肘を肋骨の近くに保つ'],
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
