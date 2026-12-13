// The Chinese caption is also the t() key, like the rest of the interface.
const benchPressFrames = [
  ['雙腳踩穩，伸臂持槓在肩上方', 'Plant your feet and hold the bar over your shoulders with straight arms', '両足を床につけ、腕を伸ばしてバーを肩の真上で持つ'],
  ['上臂向腳側約 45°，屈肘下放', 'Angle your upper arms about 45° toward your feet and bend your elbows to lower the bar', '上腕を足側へ約45°傾け、肘を曲げてバーを下ろす'],
  ['槓輕觸胸，雙腕在肘正上方', 'Touch the bar lightly to your chest with your wrists directly above your elbows', 'バーを胸に軽く触れさせ、手首を肘の真上に保つ'],
];

const bottomsUpCarryFrames = [
  ['壺底朝天，上臂前平舉、前臂朝上', 'Hold the kettlebell bottom-up with your upper arm level in front and your forearm vertical', 'ケトルベルの底を上に向け、上腕を前方へ水平に、前腕を垂直に構える'],
  ['左手輕放左腹，右腳抬起向前', 'Rest your left hand lightly on your left side and lift your right foot to step forward', '左手を左の脇腹に軽く当て、右足を持ち上げて前に出す'],
  ['右腳落在前，壺身維持在拳頭正上方', 'Plant your right foot in front, keeping the bell directly above your fist', '右足を前に着き、ケトルベル本体を拳の真上に保つ'],
];

// The optional fourth value identifies the frame cropped for the thumbnail (default 3).
const figures = [
  ['低背槓深蹲', 'low-bar-squat', [
    ['站直，槓架在後肩', 'Stand tall with the bar across your rear shoulders', 'バーを肩の後ろに担ぎ、まっすぐ立つ'],
    ['髖、膝一起彎曲', 'Bend your hips and knees together', '股関節と膝を同時に曲げる'],
    ['髖略低於膝，槓仍在後肩', 'Lower your hips just below your knees, keeping the bar on your rear shoulders', '股関節を膝より少し低くし、バーは肩の後ろに保つ'],
  ]],
  ['羅馬尼亞硬舉', 'romanian-deadlift', [
    ['膝微彎，站穩持槓，空心圈標出髖位', 'Stand firmly holding the bar with your knees slightly bent. The open circle marks your hip position', '膝を軽く曲げて立ち、バーを持つ。白抜きの丸は股関節の位置を示す'],
    ['髖向後送，軀幹前傾，槓沿大腿下滑', 'Send your hips back and tilt your torso forward, sliding the bar down along your thighs', 'お尻を後ろに引いて上体を前に倒し、バーを太ももに沿って下ろす'],
    ['臀部移到圈後，槓貼近膝下的小腿', 'Move your hips behind the circle, keeping the bar close to your shins just below your knees', 'お尻を丸の後ろまで引き、バーを膝下のすねに近づける'],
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
  ['單手屈肘壺鈴行走', 'single-arm-kb-rack-carry', bottomsUpCarryFrames],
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
  ['借力推舉', 'push-press', [
    ['槓靠前肩，屈髖屈膝淺蹲', 'Rest the bar on the front of your shoulders and dip by bending your hips and knees', 'バーを肩の前に載せ、股関節と膝を曲げて浅くしゃがむ'],
    ['腳掌蹬地伸髖伸膝，將槓送過臉前', 'Drive through your feet and extend your hips and knees to send the bar up past your face', '床を踏み込み、股関節と膝を伸ばす勢いでバーを顔の前から押し上げる'],
    ['雙腿站直，雙臂在頭頂伸直穩住槓', 'Stand tall and straighten both arms to steady the bar overhead', '両脚を伸ばして立ち、頭上で両腕を伸ばしてバーを安定させる'],
  ]],
  ['寬握直立划船', 'wide-grip-upright-row', [
    ['雙手寬於肩，持槓在大腿前', 'Grip the bar wider than shoulder width and hold it in front of your thighs', '肩幅より広く握り、バーを太ももの前に構える'],
    ['肘向外上方帶動，槓沿身前上移', 'Lead with your elbows, pulling them up and out as the bar rises close to your body', '肘を斜め外側に引き上げ、バーを体の前面に沿って上げる'],
    ['肘接近肩高，腕與槓在肘下方', 'Bring your elbows near shoulder height, keeping your wrists and the bar below them', '肘を肩の高さ近くまで上げ、手首とバーは肘より低く保つ'],
  ]],
  ['地雷管推舉', 'landmine-press', [
    ['面向固定端，右手在肩前握槓端', 'Face the anchor and hold the end of the bar in front of your right shoulder with your right hand', '固定端に向かって立ち、右手でバーの端を右肩の前に持つ'],
    ['右手沿圓弧往前上方推', 'Press the bar up and forward in an arc with your right hand', '右手で弧を描くように斜め前へ押し上げる'],
    ['右臂伸長，槓端在肩的斜前方', 'Extend your right arm so the bar ends above and in front of your shoulder', '右腕を伸ばし、肩の斜め前上方でバーの端を支える'],
  ]],
  ['坐姿啞鈴肩推', 'seated-dumbbell-press', [
    ['靠穩椅背，啞鈴在肩外側', 'Rest your back against the pad and hold the dumbbells just outside your shoulders', '背もたれに背中をつけ、ダンベルを肩の外側に構える'],
    ['雙腳踩穩，將兩支啞鈴推高', 'Plant both feet and press the dumbbells up', '両足を床につけ、両方のダンベルを押し上げる'],
    ['雙臂伸直，啞鈴在肩膀上方', 'Straighten your arms with a dumbbell above each shoulder', '両腕を伸ばし、それぞれの肩の上でダンベルを支える'],
  ]],
  ['阿諾推舉', 'arnold-press', [
    ['掌心朝自己，雙肘收在胸前', 'Face your palms toward you and bring your elbows together in front of your chest', '手のひらを自分に向け、両肘を胸の前に寄せる'],
    ['雙肘打開，邊上推邊轉掌', 'Open your elbows and rotate your palms as you press up', '両肘を開き、手のひらの向きを変えながら押し上げる'],
    ['手臂在頭頂伸直，掌心轉向前方', 'Straighten your arms overhead with your palms facing forward', '頭上で両腕を伸ばし、手のひらを前に向ける'],
  ]],
  ['半跪單手啞鈴肩推', 'half-kneeling-dumbbell-press', [
    ['右膝跪地、左腳踩穩，右手持鈴在肩側', 'Kneel on your right knee, plant your left foot and hold the dumbbell beside your right shoulder', '右膝を床につき、左足裏を床につけ、右手でダンベルを肩の横に構える'],
    ['維持半跪，右手將鈴往上推', 'Stay in the half-kneeling position and press the dumbbell up with your right hand', '片膝立ちを保ち、右手でダンベルを押し上げる'],
    ['右臂在肩上伸直，雙腿維持原位', 'Straighten your right arm above your shoulder, keeping both legs in place', '両脚の位置を保ったまま、右腕を肩の上で伸ばす'],
  ]],
  ['啞鈴側平舉', 'dumbbell-lateral-raise', [
    ['雙肘微彎，持鈴站穩', 'Stand steady with a dumbbell in each hand and a slight bend in both elbows', '両手にダンベルを持ち、肘を少し曲げて安定した姿勢で立つ'],
    ['雙肘帶動，向外略向前抬', 'Lead with your elbows, raising your arms out and slightly forward', '肘でリードしながら、両腕を真横より少し前へ上げる'],
    ['肘近肩高，手腕略低於肘', 'Bring your elbows near shoulder height with your wrists slightly lower', '肘を肩の高さ近くまで上げ、手首は肘より少し低く保つ'],
  ]],
  ['啞鈴俯身反向飛鳥', 'bent-over-dumbbell-reverse-fly', [
    ['屈髖俯身，肘微彎，雙鈴垂在肩下', 'Hinge at the hips with a slight bend in your elbows and let the dumbbells hang below your shoulders', '股関節から上体を倒し、肘を少し曲げてダンベルを肩の下に垂らす'],
    ['肘保持微彎，雙手向兩側畫弧', 'Keep your elbows slightly bent and sweep your hands out to the sides', '肘の曲げ具合を保ち、両手で弧を描くように左右へ開く'],
    ['上臂展至肩線，雙手仍在肘外', 'Raise your upper arms in line with your shoulders, keeping your hands outside your elbows', '上腕を肩と一直線になるまで開き、手は肘より外側に保つ'],
  ]],
  ['上斜俯臥 Y 舉', 'incline-prone-y-raise', [
    ['面朝下趴在上斜椅，雙鈴垂在肩下', 'Lie face down on an incline bench with the dumbbells hanging below your shoulders', 'インクラインベンチにうつ伏せになり、ダンベルを肩の下に垂らす'],
    ['胸腹貼穩椅墊，雙臂向斜前方抬起', 'Keep your chest and abdomen on the pad and raise your arms diagonally forward', '胸とお腹をパッドにつけたまま、両腕を斜め前に上げる'],
    ['雙手舉過頭側，手臂與軀幹成 Y 字', 'Raise your hands past either side of your head so your arms and torso form a Y', '両手を頭の両脇から上げ、腕と胴体でY字を作る'],
  ]],
  ['機械肩推', 'machine-shoulder-press', [
    ['背靠椅墊，屈肘握住肩旁把手', 'Rest your back on the pad and bend your elbows to grip the handles beside your shoulders', '背中をパッドにつけ、肘を曲げて肩の横のハンドルを握る'],
    ['腳踩穩，將兩側把手一起向上推', 'Plant your feet and press both handles up together', '両足を床につけ、左右のハンドルを同時に押し上げる'],
    ['把手推至頭頂上方，雙臂接近伸直', 'Press the handles overhead until your arms are nearly straight', 'ハンドルを頭上まで押し上げ、両腕をほぼ伸ばす'],
  ]],
  ['機械側平舉', 'machine-lateral-raise', [
    ['坐直屈肘，上臂外側貼住軟墊', 'Sit upright with your elbows bent and the outsides of your upper arms against the pads', '背すじを伸ばして座り、肘を曲げて上腕の外側をパッドに当てる'],
    ['雙肘向外抬，帶動兩側軟墊', 'Lift your elbows out to the sides to raise both pads', '両肘を外側に持ち上げ、左右のパッドを押し上げる'],
    ['上臂抬至約肩高，前臂仍朝前', 'Raise your upper arms to about shoulder height, keeping your forearms pointing forward', '前腕を前に向けたまま、上腕を肩の高さまで上げる'],
  ]],
  ['滑輪側平舉', 'cable-lateral-raise', [
    ['左側朝低滑輪，右手在大腿前握單把', 'Stand with your left side toward the low pulley and grip the handle in front of your thighs with your right hand', '左側を下段プーリーに向け、右手で太ももの前のハンドルを握る'],
    ['左手扶架，右臂向外上方畫弧', 'Steady yourself on the frame with your left hand and sweep your right arm up and out', '左手で支柱を持ち、右腕を弧を描くように外側へ上げる'],
    ['右手到約肩高，鋼索斜向對側低輪', 'Raise your right hand to about shoulder height with the cable running diagonally to the opposite low pulley', '右手を肩の高さまで上げると、ケーブルが反対側の下段プーリーへ斜めに伸びる'],
  ]],
  ['反向蝴蝶機', 'reverse-pec-deck', [
    ['胸貼墊，雙手向前握住肩高把手', 'Rest your chest against the pad and reach forward to grip the handles at shoulder height', '胸をパッドにつけ、両手を前に伸ばして肩の高さのハンドルを握る'],
    ['肘微彎，兩臂向兩側展開', 'Keep your elbows slightly bent and open your arms out to the sides', '肘を少し曲げたまま、両腕を左右に開く'],
    ['把手分到身體兩側，上臂接近肩高', 'Bring the handles out to either side with your upper arms near shoulder height', 'ハンドルを体の両脇まで開き、上腕を肩に近い高さに保つ'],
  ]],
  ['臉拉', 'face-pull', [
    ['面向高滑輪，雙手向前各握一端繩', 'Face the high pulley and reach forward to grip one end of the rope in each hand', '上段プーリーに向かい、両手を前に伸ばしてロープの両端を握る'],
    ['肘向兩側打開，將繩拉向臉', 'Open your elbows to the sides and pull the rope toward your face', '両肘を左右に開きながら、ロープを顔に引き寄せる'],
    ['兩手分至額頭兩旁，肘向外、前臂上轉', 'Separate your hands to either side of your forehead, with elbows out and forearms rotated up', '肘を外に向け、前腕を上に回しながら両手を額の左右に引き分ける'],
  ]],
  ['槓鈴彎舉', 'barbell-curl', [
    ['雙手仰握直槓，槓在大腿前', 'Hold a straight bar in front of your thighs with an underhand grip', 'ストレートバーを逆手で握り、太ももの前に構える'],
    ['上臂留在身側，屈肘將槓往前上方帶', 'Keep your upper arms at your sides and bend your elbows to curl the bar forward and up', '上腕を体側に保ち、肘を曲げてバーを前から上へ持ち上げる'],
    ['槓接近前肩，站姿與雙肘保持穩定', 'Bring the bar near the front of your shoulders, keeping your stance and elbows steady', 'バーを肩の前まで引き寄せ、立ち姿勢と肘の位置を保つ'],
  ]],
  ['EZ 槓彎舉', 'ez-bar-curl', [
    ['雙手托住 EZ 槓的對稱斜握段', 'Take an underhand grip on matching angled sections of the EZ bar', 'EZバーの左右対称の斜め部分を逆手で握る'],
    ['保持手腕平順，屈肘向上彎舉', 'Keep your wrists in line with your forearms and bend your elbows to curl the bar up', '手首と前腕を一直線に保ち、肘を曲げてバーを上げる'],
    ['彎槓升至前肩附近，握點仍在兩側斜段', 'Bring the bar near the front of your shoulders, keeping both hands on the angled grips', '左右の斜め部分を握ったまま、バーを肩の前まで引き上げる'],
  ]],
  ['牧師椅彎舉', 'barbell-preacher-curl', [
    ['坐穩，上臂貼斜墊，雙手向前下方握槓', 'Sit with your upper arms against the sloped pad and reach down and forward to grip the bar', '上腕を斜めのパッドにつけて座り、斜め前下方でバーを握る'],
    ['雙肘留在墊面，前臂帶槓上轉', 'Keep your elbows on the pad and curl the bar up with your forearms', '両肘をパッドにつけたまま、前腕を起こしてバーを上げる'],
    ['槓靠近肩前，上臂仍貼著斜墊', 'Bring the bar toward the front of your shoulders with your upper arms still on the pad', '上腕をパッドにつけたまま、バーを肩の前に引き寄せる'],
  ]],
  ['拖曳彎舉', 'barbell-drag-curl', [
    ['站直，掌心向前握槓在腿前', 'Stand upright with the bar in front of your thighs and your palms facing forward', 'まっすぐに立ち、手のひらを前に向けてバーを太ももの前に持つ'],
    ['將雙肘往後帶，槓沿腹部上移', 'Draw your elbows back and pull the bar up along your abdomen', '両肘を後ろに引き、バーをお腹に沿って引き上げる'],
    ['肘移到身體後方，槓貼近上腹', 'Bring your elbows behind your torso with the bar close to your upper abdomen', '肘を体より後ろに引き、バーを上腹部に近づける'],
  ]],
  ['反握彎舉', 'reverse-barbell-curl', [
    ['雙手覆握直槓，手背朝前', 'Take an overhand grip on a straight bar with the backs of your hands facing forward', '手の甲を前に向け、ストレートバーを順手で握る'],
    ['上臂停在身側，手背帶槓上轉', 'Keep your upper arms at your sides and curl the bar up, leading with the backs of your hands', '上腕を体側に保ち、手の甲からバーを引き上げる'],
    ['維持覆握，將槓舉近胸前', 'Maintain your overhand grip and curl the bar toward your chest', '順手を保ち、バーを胸の前まで引き上げる'],
  ]],
  ['啞鈴交替彎舉', 'alternating-dumbbell-curl', [
    ['站穩，雙手持鈴垂在身側', 'Stand steady with a dumbbell hanging at each side', '安定した姿勢で立ち、ダンベルを両手に持って体の横に垂らす'],
    ['右手彎舉、掌心轉向肩，左手垂下', 'Curl the right dumbbell, turning your palm toward your shoulder while your left arm hangs down', '左腕を下げたまま、右のダンベルを上げながら手のひらを肩に向ける'],
    ['放下右手，再換左手彎舉', 'Lower the right dumbbell, then curl the left', '右のダンベルを下ろし、次に左のダンベルを上げる'],
  ]],
  ['錘式彎舉', 'hammer-curl', [
    ['雙手握鈴，掌心相對', 'Hold the dumbbells with your palms facing each other', '手のひらを向かい合わせてダンベルを持つ'],
    ['保持中立握，雙肘彎曲，拇指側上抬', 'Keep your neutral grip and bend both elbows, lifting the dumbbells thumb side first', '握りを保ったまま両肘を曲げ、親指側からダンベルを上げる'],
    ['雙鈴靠近肩前，掌心仍相對', 'Bring the dumbbells toward the front of your shoulders with your palms still facing each other', '手のひらを向かい合わせたまま、ダンベルを肩の前に引き寄せる'],
  ]],
  ['上斜啞鈴彎舉', 'incline-dumbbell-curl', [
    ['坐靠斜椅，雙臂自肩下垂', 'Sit back against an incline bench with your arms hanging from your shoulders', 'インクラインベンチに背中をつけて座り、両腕を肩から垂らす'],
    ['上臂留在身側，彎肘抬起雙鈴', 'Keep your upper arms by your sides and bend your elbows to curl both dumbbells', '上腕を体側に保ち、両肘を曲げてダンベルを上げる'],
    ['雙鈴靠近肩前，背仍靠著斜墊', 'Bring the dumbbells toward the front of your shoulders with your back still on the pad', '背中をパッドにつけたまま、ダンベルを肩の前に引き寄せる'],
  ]],
  ['蜘蛛彎舉', 'spider-curl', [
    ['胸腹貼斜椅，雙手在肩下持鈴', 'Rest your chest and abdomen on an incline bench with the dumbbells below your shoulders', 'インクラインベンチに胸とお腹をつけ、肩の下でダンベルを持つ'],
    ['上臂朝地，雙肘彎曲舉鈴', 'Keep your upper arms pointing toward the floor and bend your elbows to lift the dumbbells', '上腕を床に向けたまま、両肘を曲げてダンベルを上げる'],
    ['雙鈴收向肩前，胸仍貼住斜墊', 'Curl the dumbbells toward the front of your shoulders with your chest still on the pad', '胸をパッドにつけたまま、ダンベルを肩の前に引き寄せる'],
  ]],
  ['集中彎舉', 'concentration-curl', [
    ['坐穩張腿，右上臂抵住右大腿內側', 'Sit with your legs apart and brace your right upper arm against your inner right thigh', '脚を開いて座り、右の上腕を右太ももの内側に当てる'],
    ['右肘留在原位，將鈴從腿間抬起', 'Keep your right elbow in place and lift the dumbbell from between your legs', '右肘の位置を保ち、脚の間からダンベルを持ち上げる'],
    ['啞鈴收向右肩，左手仍撐左腿', 'Curl the dumbbell toward your right shoulder with your left hand still braced on your left leg', '左手を左脚についたまま、ダンベルを右肩に引き寄せる'],
  ]],
  ['單手牧師椅啞鈴彎舉', 'single-arm-dumbbell-preacher-curl', [
    ['右上臂貼斜墊，持鈴向前下方伸臂', 'Rest your right upper arm on the sloped pad and hold the dumbbell with your arm extended forward and down', '右の上腕を斜めのパッドにつけ、ダンベルを持って腕を斜め前下方へ伸ばす'],
    ['保持上臂貼墊，屈肘提鈴', 'Keep your upper arm on the pad and bend your elbow to lift the dumbbell', '上腕をパッドにつけたまま、肘を曲げてダンベルを上げる'],
    ['啞鈴收向肩前，右肘留在墊上', 'Curl the dumbbell toward the front of your shoulder with your right elbow still on the pad', '右肘をパッドにつけたまま、ダンベルを肩の前に引き寄せる'],
  ]],
  ['滑輪彎舉', 'cable-curl', [
    ['面向低滑輪，掌心向前仰握直桿', 'Face the low pulley and grip the straight bar with your palms facing forward', '下段プーリーに向かい、手のひらを前に向けてストレートバーを逆手で握る'],
    ['上臂貼近身側，雙肘彎起直桿', 'Keep your upper arms near your sides and bend both elbows to curl the bar up', '上腕を体側に寄せ、両肘を曲げてバーを引き上げる'],
    ['直桿到胸前，雙肘仍在身側', 'Raise the bar in front of your chest with your elbows still at your sides', '肘を体側に保ったまま、バーを胸の前まで上げる'],
  ]],
  ['繩索錘式彎舉', 'rope-hammer-curl', [
    ['面向低滑輪，掌心相對各握一端繩', 'Face the low pulley and grip one rope end in each hand with your palms facing each other', '下段プーリーに向かい、手のひらを向かい合わせてロープの両端を握る'],
    ['上臂留在身側，同時彎起兩端繩', 'Keep your upper arms at your sides and curl both rope ends up together', '上腕を体側に保ち、ロープの両端を同時に引き上げる'],
    ['雙手到肩前，掌心仍相對', 'Bring your hands in front of your shoulders with your palms still facing each other', '手のひらを向かい合わせたまま、両手を肩の前まで上げる'],
  ]],
  ['貝氏滑輪彎舉', 'bayesian-cable-curl', [
    ['背對低滑輪，右手在身後握單把', 'Face away from the low pulley and grip the handle behind you with your right hand', '下段プーリーに背を向け、右手で体の後ろのハンドルを握る'],
    ['右上臂留在軀幹後方，屈肘帶起把手', 'Keep your right upper arm behind your torso and bend your elbow to lift the handle', '右の上腕を体の後ろに保ち、肘を曲げてハンドルを引き上げる'],
    ['把手收到身側前方，右肘仍在肩後', 'Curl the handle just in front of your body, keeping your right elbow behind your shoulder', '右肘を肩より後ろに保ち、ハンドルを体の右側から少し前へ引き寄せる'],
  ]],
  ['機械牧師椅彎舉', 'machine-preacher-curl', [
    ['上臂靠斜墊，肘對準機械轉軸', 'Rest your upper arms on the sloped pad and line your elbows up with the machine pivot', '上腕を斜めのパッドにつけ、肘の位置をマシンの回転軸に合わせる'],
    ['固定上臂，屈肘抬起機械把手', 'Keep your upper arms still and bend your elbows to raise the handles', '上腕を動かさず、肘を曲げてハンドルを引き上げる'],
    ['把手靠近肩前，上臂仍貼著斜墊', 'Bring the handles toward the front of your shoulders with your upper arms still on the pad', '上腕をパッドにつけたまま、ハンドルを肩の前に引き寄せる'],
  ]],
  ['窄握臥推', 'close-grip-bench-press', [
    ['平躺，雙手約與肩同寬握槓', 'Lie on your back and grip the bar about shoulder-width apart', 'あおむけになり、肩幅ほどの手幅でバーを握る'],
    ['屈肘下放，兩肘沿肋側移動', 'Bend your elbows to lower the bar, keeping them close to your ribs', '両肘を肋骨に沿わせながら曲げ、バーを下ろす'],
    ['槓輕觸胸骨下段，手腕在肘上方', 'Touch the bar lightly to your lower sternum with your wrists above your elbows', '手首を肘の上に保ち、バーを胸骨の下部に軽く触れさせる'],
  ]],
  ['仰臥槓鈴臂屈伸', 'lying-barbell-triceps-extension', [
    ['平躺，雙臂伸直略朝頭端持槓', 'Lie on your back and hold the bar with straight arms angled slightly toward your head', 'あおむけになり、伸ばした両腕を少し頭側に傾けてバーを持つ'],
    ['上臂穩住，屈肘把槓繞過頭頂', 'Keep your upper arms steady and bend your elbows to arc the bar over the top of your head', '上腕を動かさず、肘を曲げてバーを頭の上から後ろへ弧を描くように下ろす'],
    ['槓降在頭後，伸肘循原路回推', 'Lower the bar behind your head, then straighten your elbows to press it back along the same path', 'バーを頭の後ろまで下ろしたら、肘を伸ばして同じ軌道で押し戻す'],
  ]],
  ['JM 推', 'jm-press', [
    ['平躺窄握，伸臂將槓穩在上胸上方', 'Lie on your back and hold the bar over your upper chest with a narrow grip and straight arms', 'あおむけになり、狭い手幅でバーを握り、両腕を伸ばして胸の上部の真上に構える'],
    ['屈肘並保持肘高，槓向下巴前方降', 'Keep your elbows high as you bend them and lower the bar toward the front of your chin', '肘の高さを保ちながら曲げ、バーをあごの前に向けて下ろす'],
    ['前臂靠近上臂就停，槓與頸部留有空隙', 'Stop when your forearms approach your upper arms, leaving a gap between the bar and your neck', '前腕が上腕に近づいたら止め、バーと首の間にすき間を残す'],
  ]],
  ['啞鈴過頭伸展', 'overhead-dumbbell-triceps-extension', [
    ['雙掌托同一鈴頭，屈肘垂鈴於腦後', 'Cup one end of the dumbbell in both palms and bend your elbows to let it hang behind your head', 'ダンベルの片端を両手のひらで支え、肘を曲げて頭の後ろに垂らす'],
    ['上臂留在耳旁，雙肘向上伸展', 'Keep your upper arms beside your ears and straighten your elbows to raise the dumbbell', '上腕を耳の横に保ち、両肘を伸ばしてダンベルを上げる'],
    ['雙手在頭頂合托一鈴，軀幹直立', 'Support the dumbbell overhead with both hands and keep your torso upright', '上体をまっすぐに保ち、頭上でダンベルを両手で支える'],
  ]],
  ['上斜仰臥臂屈伸', 'incline-dumbbell-triceps-extension', [
    ['背靠斜椅，掌心相對伸臂持雙鈴', 'Rest your back on the incline bench and hold the dumbbells with straight arms and palms facing each other', 'インクラインベンチに背中をつけ、手のひらを向かい合わせ、両腕を伸ばしてダンベルを持つ'],
    ['上臂固定，兩手沿頭部兩側往後放', 'Keep your upper arms still and lower the dumbbells past either side of your head', '上腕を動かさず、ダンベルを頭の両脇に沿って後ろに下ろす'],
    ['雙鈴分居頭後兩側，伸肘舉回', 'Bring the dumbbells behind either side of your head, then straighten your elbows to raise them again', 'ダンベルを頭の後ろの左右に下ろしたら、肘を伸ばして元の位置に上げる'],
  ]],
  ['單手過頭啞鈴伸展', 'single-arm-overhead-dumbbell-extension', [
    ['右手握鈴柄，屈肘將鈴置於頭後', 'Grip the dumbbell handle in your right hand and bend your elbow to bring it behind your head', '右手でダンベルの柄を握り、肘を曲げてダンベルを頭の後ろに構える'],
    ['右肘朝上，前臂帶鈴抬起', 'Point your right elbow up and raise the dumbbell by moving your forearm', '右肘を上に向け、前腕を動かしてダンベルを上げる'],
    ['右臂向上伸長，左手仍在身側', 'Straighten your right arm overhead and keep your left hand at your side', '右腕を上に伸ばし、左手は体の横に置く'],
  ]],
  ['啞鈴俯身臂屈伸', 'dumbbell-triceps-kickback', [
    ['左掌與左膝撐椅，右肘貼身屈曲', 'Brace your left palm and knee on the bench with your right elbow bent and tucked in', '左手と左膝をベンチについて支え、右肘を曲げて体側に寄せる'],
    ['固定右肘，前臂將啞鈴向後送', 'Keep your right elbow still and move your forearm to send the dumbbell back', '右肘を動かさず、前腕を伸ばしてダンベルを後ろへ送る'],
    ['右臂沿身側伸長，啞鈴在髖後', 'Extend your right arm alongside your torso with the dumbbell behind your hip', '右腕を体側に沿って伸ばし、ダンベルを腰の後ろまで上げる'],
  ]],
  ['雙槓撐體（三頭）', 'triceps-dip', [
    ['直臂撐起，屈膝讓雙腳離地', 'Support yourself on straight arms and bend your knees to lift your feet off the floor', '両腕を伸ばして体を支え、膝を曲げて足を床から浮かせる'],
    ['軀幹近直立，雙肘向後彎', 'Keep your torso nearly upright and bend your elbows back', '上体をほぼ垂直に保ち、両肘を後ろに曲げる'],
    ['降至肘約直角，肩仍高於肘', 'Lower until your elbows are bent about 90°, with your shoulders still above them', '肘がほぼ直角になるまで下ろし、肩は肘より高く保つ'],
  ]],
  ['鑽石伏地挺身', 'diamond-push-up', [
    ['胸下雙手靠近，食指與拇指圍出菱形', 'Place your hands close together under your chest, forming a diamond with your index fingers and thumbs', '胸の下で両手を寄せ、左右の人差し指と親指でひし形を作る'],
    ['雙肘往身後彎，胸與髖同步下降', 'Bend your elbows back and lower your chest and hips together', '両肘を後ろに曲げ、胸と腰を一緒に下ろす'],
    ['胸靠近雙手，身體仍成一直線', 'Bring your chest close to your hands, keeping your body in a straight line', '体を一直線に保ったまま、胸を両手に近づける'],
  ]],
  ['板凳撐體', 'bench-dip', [
    ['背向平椅，雙掌撐椅緣，屈膝踩穩', 'Face away from the bench with your palms on its edge, knees bent and feet planted', 'ベンチに背を向け、両手を縁につき、膝を曲げて両足を床につける'],
    ['臀部貼近椅前，屈肘讓身體下降', 'Keep your hips close to the front edge and bend your elbows to lower your body', 'お尻をベンチの縁に近づけたまま、肘を曲げて体を下ろす'],
    ['雙肘約直角，肩膀仍在肘上方', 'Bend your elbows to about 90°, keeping your shoulders above them', '両肘をほぼ直角に曲げ、肩は肘より高く保つ'],
  ]],
  ['直槓滑輪下壓', 'straight-bar-triceps-pushdown', [
    ['面向高滑輪，雙手覆握直槓、肘靠身側', 'Face the high pulley and take an overhand grip on the straight bar with your elbows at your sides', '上段プーリーに向かい、ストレートバーを順手で握って肘を体側に寄せる'],
    ['上臂穩住，前臂繞肘向下壓', 'Keep your upper arms steady and pivot at the elbows to press the bar down', '上腕を動かさず、肘を軸に前腕でバーを押し下げる'],
    ['手肘伸開，直槓停在大腿前', 'Straighten your elbows until the bar is in front of your thighs', '両肘を伸ばし、バーを太ももの前で止める'],
  ]],
  ['繩索下壓', 'rope-triceps-pushdown', [
    ['面向高滑輪，兩手各握一端繩', 'Face the high pulley and grip one end of the rope in each hand', '上段プーリーに向かい、ロープの両端をそれぞれの手で握る'],
    ['手肘留在身側，將繩往下壓', 'Keep your elbows at your sides and press the rope down', '肘を体側に保ったまま、ロープを押し下げる'],
    ['肘伸開，兩端繩分到大腿兩旁', 'Straighten your elbows and spread the rope ends to either side of your thighs', '両肘を伸ばし、ロープの両端を太ももの外側へ開く'],
  ]],
  ['過頭繩索伸展', 'overhead-rope-triceps-extension', [
    ['背對低滑輪，肘舉高、雙手握繩在頭後', 'Face away from the low pulley, raise your elbows and hold the rope behind your head', '下段プーリーに背を向け、両肘を高く上げて頭の後ろでロープを握る'],
    ['上臂靠近耳側，向上伸肘', 'Keep your upper arms close to your ears and extend your elbows upward', '上腕を耳の近くに保ち、両肘を上に向かって伸ばす'],
    ['雙手伸到頭頂，鋼索從背後通往低輪', 'Reach overhead with both hands as the cable runs down behind you to the low pulley', '両手を頭上に伸ばすと、ケーブルが背中側から下段プーリーへ伸びる'],
  ]],
  ['單手滑輪下壓', 'single-arm-cable-pushdown', [
    ['右手覆握高滑輪單把，右肘靠身側', 'Take an overhand grip on the high-pulley handle with your right hand and tuck your right elbow in', '右手で上段プーリーのハンドルを順手で握り、右肘を体側に寄せる'],
    ['左手扶穩立柱，右肘向下伸開', 'Steady yourself on the upright with your left hand and straighten your right elbow to press down', '左手で支柱を持ち、右肘を伸ばして下に押す'],
    ['單把到右大腿旁，右上臂仍貼近身側', 'Bring the handle beside your right thigh with your upper arm still close to your side', '右の上腕を体側に寄せたまま、ハンドルを右太ももの横まで下ろす'],
  ]],
  ['機械三頭下壓', 'seated-machine-triceps-dip', [
    ['坐穩握住兩側把手，屈肘約九十度', 'Sit firmly and grip the handles at your sides with your elbows bent about 90°', '安定した姿勢で座り、左右のハンドルを握って肘を約90度に曲げる'],
    ['背靠椅墊，雙手一起向下壓', 'Keep your back against the pad and press down with both hands together', '背中をパッドにつけたまま、両手で同時に押し下げる'],
    ['把手降至髖旁，雙肘接近伸直', 'Lower the handles beside your hips until your elbows are nearly straight', 'ハンドルを腰の横まで下げ、両肘をほぼ伸ばす'],
  ]],
  ['高背槓深蹲', 'high-bar-back-squat', [
    ['槓置上斜方肌，雙手握穩', 'Rest the bar across your upper traps and grip it firmly with both hands', 'バーを僧帽筋上部に担ぎ、両手でしっかり握る'],
    ['屈髖屈膝下蹲，整個腳掌踩地', 'Bend your hips and knees to squat, keeping your whole foot on the floor', '足裏全体を床につけたまま、股関節と膝を曲げてしゃがむ'],
    ['到達蹲底，槓仍在中足上方', 'At the bottom, keep the bar over the middle of your feet', 'しゃがみ切った位置でも、バーを足の中央の真上に保つ'],
  ]],
  ['暫停深蹲', 'pause-squat', [
    ['上背扛槓，屈髖屈膝下蹲', 'With the bar on your upper back, bend your hips and knees to squat', 'バーを背中の上部に担ぎ、股関節と膝を曲げてしゃがむ'],
    ['下蹲至底部，保持張力停住', 'Pause at the bottom, keeping tension throughout your body', 'しゃがみ切った位置で、体の緊張を保ったまま止まる'],
    ['由停點起身，髖膝一起伸展', 'Rise from the pause, straightening your hips and knees together', '止めた位置から、股関節と膝を同時に伸ばして立ち上がる'],
  ], 2],
  ['前蹲舉', 'front-squat', [
    ['槓由前肩承托，雙肘朝前抬高', 'Rest the bar on the front of your shoulders and point your elbows forward and up', 'バーを肩の前で支え、両肘を前に向けて高く上げる'],
    ['屈髖屈膝下降，肘繼續朝前', 'Bend your hips and knees to lower, keeping your elbows forward', '両肘を前に向けたまま、股関節と膝を曲げてしゃがむ'],
    ['蹲至底部，胸挺起，肘仍抬高', 'At the bottom, keep your chest up and your elbows high', 'しゃがみ切った位置でも胸を張り、両肘を高く保つ'],
  ]],
  ['澤奇深蹲', 'zercher-squat', [
    ['槓放兩側肘窩，前臂向上抱穩', 'Cradle the bar in the crooks of your elbows with your forearms pointing up', 'バーを両肘の内側に載せ、前腕を上に向けて抱える'],
    ['雙臂夾緊槓身，屈髖屈膝', 'Hold the bar tight against you as you bend your hips and knees', '両腕でバーを抱えたまま、股関節と膝を曲げる'],
    ['蹲底時槓仍在肘窩，雙腳踩穩', 'At the bottom, keep your feet planted and the bar in the crooks of your elbows', 'しゃがみ切った位置でも両足で床を踏み、バーを両肘の内側に保つ'],
  ]],
  ['安全槓深蹲', 'safety-bar-squat', [
    ['肩墊貼穩，雙手握住前把手', 'Set the pads firmly on your shoulders and grip the front handles', '肩にパッドを密着させ、両手で前のハンドルを握る'],
    ['握穩把手，屈髖屈膝下蹲', 'Keep a firm grip as you bend your hips and knees to squat', 'ハンドルを握ったまま、股関節と膝を曲げてしゃがむ'],
    ['蹲至底部，偏置槓片在肩槓前下方', 'At the bottom, the plates hang below and slightly in front of the bar on your shoulders', 'しゃがみ切ると、プレートは肩に担いだバーより前方で低い位置にくる'],
  ]],
  ['高腳杯深蹲', 'goblet-squat', [
    ['站穩，雙掌將一支啞鈴直立托在胸前', 'Stand firmly and cradle one dumbbell upright at your chest with both palms', 'しっかり立ち、ダンベル1個を胸の前で縦にして両手のひらで支える'],
    ['髖膝一起彎，保持腳跟踩地', 'Bend your hips and knees together, keeping your heels on the floor', 'かかとを床につけたまま、股関節と膝を同時に曲げる'],
    ['圖中髖摺略低於膝頂，全腳掌踩穩', 'Here the hip crease is just below the top of the knee, with both feet flat', '図では股関節の折れ目が膝の上端より少し低く、足裏全体が床についている'],
  ]],
  ['走路弓箭步', 'dumbbell-walking-lunge', [
    ['右腳在前踩穩，屈膝讓左膝靠近地面', 'Plant your right foot in front and bend your knees to lower your left knee toward the floor', '右足を前について両膝を曲げ、左膝を床に近づける'],
    ['右腳推地起身，左腳抬起往前擺', 'Push through your right foot to rise and swing your left foot forward', '右足で床を押して立ち上がり、左足を浮かせて前に振り出す'],
    ['左腳向前落地屈膝，右腳轉為後腳', 'Land on your left foot and bend your knees, with your right foot now behind you', '左足を前について両膝を曲げる。今度は右足が後ろになる'],
  ]],
  ['登階', 'dumbbell-step-up', [
    ['右腳整掌踩臺，左腳仍在地面', 'Place your whole right foot on the step with your left foot on the floor', '右の足裏全体を台に乗せ、左足は床に置く'],
    ['右腿推起身體，左腳離地', 'Push up with your right leg, lifting your left foot off the floor', '右脚で体を押し上げ、左足を床から離す'],
    ['右髖膝伸直，左腳跟上臺面站穩', 'Straighten your right hip and knee and bring your left foot up to stand on the step', '右の股関節と膝を伸ばし、左足も台に乗せて安定して立つ'],
  ]],
  ['腿推', 'leg-press', [
    ['雙腳約肩寬踩在踏板中段，腳尖微外', 'Set your feet about shoulder-width apart midway up the plate, toes turned slightly out', '足を肩幅ほどに開いてプレートの中央に置き、つま先を少し外に向ける'],
    ['腳跟與前掌貼板，雙膝循腳尖方向伸展', 'Keep your heels and forefeet on the plate as you extend your knees in line with your toes', 'かかとと前足部をプレートにつけたまま、つま先の向きに沿って両膝を伸ばす'],
    ['踏板沿斜軌推遠，膝微彎、臀部貼墊', 'Press the plate away along the angled rails, keeping your knees slightly bent and hips on the pad', '斜めのレールに沿ってプレートを押し、膝は軽く曲げたままお尻をパッドにつけておく'],
  ]],
  ['哈克深蹲', 'hack-squat', [
    ['雙腳約肩寬踩在板面中段，足尖微外', 'Set your feet about shoulder-width apart in the middle of the platform, toes turned slightly out', '両足を肩幅ほどに開いて足台の中央に置き、つま先を少し外に向ける'],
    ['肩背貼墊沿軌下降，雙膝朝足尖方向彎曲', 'Keep your shoulders and back on the pad as you descend along the rails, bending your knees in line with your toes', '肩と背中をパッドにつけ、つま先の向きに膝を曲げながらレールに沿って下がる'],
    ['蹲至底部，兩腳掌仍完整踩在踏板內', 'At the bottom, keep both feet flat and fully on the platform', 'しゃがみ切った位置でも、両足の裏全体を足台の上につけておく'],
  ]],
  ['史密斯深蹲', 'smith-machine-squat', [
    ['上背承槓，雙手握在兩側滑座之間', 'Rest the bar on your upper back and grip it between the sliders', 'バーを背中の上部に担ぎ、左右のスライダーの間で握る'],
    ['保持雙腳踩穩，屈髖屈膝', 'Keep your feet planted and bend your hips and knees', '両足で床を踏み、股関節と膝を曲げる'],
    ['蹲低時，兩端滑座仍扣在原導軌上', 'As you squat low, both sliders stay engaged on their guide rails', '深くしゃがんでも、両端のスライダーはそれぞれのガイドレールに沿ったまま'],
  ]],
  ['鐘擺深蹲', 'pendulum-squat', [
    ['肩抵雙墊，兩手握把，腳踩固定踏台', 'Press your shoulders into the pads, grip the handles and plant your feet on the fixed platform', '両肩をパッドに当て、ハンドルを握り、固定された足台に両足を置く'],
    ['屈膝下蹲，肩墊隨擺臂向下畫弧', 'Bend your knees to squat as the shoulder pads arc down with the lever arm', '膝を曲げてしゃがむと、肩パッドはアームと一緒に弧を描いて下がる'],
    ['髖膝彎曲，擺臂端降低、後方轉軸固定', 'As your hips and knees bend, the end of the arm drops while the rear pivot stays fixed', '股関節と膝が曲がるとアームの先端が下がり、後方の支点は動かない'],
  ]],
  ['腿伸展', 'leg-extension', [
    ['坐穩對齊膝軸，小腿前側貼滾墊', 'Sit with your knees aligned with the pivot and your shins against the roller', '膝をマシンの回転軸に合わせて座り、すねをローラーパッドに当てる'],
    ['伸膝抬起滾墊，大腿留在坐墊上', 'Straighten your knees to raise the roller, keeping your thighs on the seat', '太ももを座面につけたまま、膝を伸ばしてローラーパッドを持ち上げる'],
    ['小腿向前接近水平，滾墊仍在腳踝上方', 'Raise your shins forward until nearly level, keeping the roller just above your ankles', 'ローラーパッドを足首のすぐ上に当てたまま、すねがほぼ水平になるまで前に上げる'],
  ]],
  ['停頓羅馬尼亞硬舉', 'romanian-deadlift', [
    ['站穩，雙手在大腿前持槓', 'Stand firmly with the bar in both hands in front of your thighs', '両足でしっかり立ち、バーを両手で太ももの前に持つ'],
    ['保持膝微彎，髖向後送，槓貼腿下降', 'Keep your knees slightly bent and send your hips back, lowering the bar close to your legs', '膝を軽く曲げたままお尻を後ろに引き、バーを脚に沿って下ろす'],
    ['在能穩住腰背的最低點停頓，再伸髖起身', 'Pause at the lowest point where you can keep your back stable, then extend your hips to stand', '腰と背中を安定させられる一番低い位置で止め、股関節を伸ばして立ち上がる'],
  ]],
  ['直腿硬舉', 'stiff-leg-deadlift', [
    ['站直持槓，雙膝放鬆，雙腳踩穩', 'Stand tall holding the bar, with your knees relaxed and feet firmly planted', '両足で床を踏み、膝の力を抜き、バーを持ってまっすぐ立つ'],
    ['臀部往後送，膝微彎，槓沿腿下放', 'Push your hips back and lower the bar along your legs with your knees slightly bent', 'お尻を後ろに引き、膝を軽く曲げたままバーを脚に沿って下ろす'],
    ['槓過膝後，膝再稍彎、臀略降，槓片落地', 'Once the bar passes your knees, bend them a little more and lower your hips slightly until the plates touch down', 'バーが膝を過ぎたら膝をもう少し曲げ、お尻を少し下げてプレートを床につける'],
  ]],
  ['早安式', 'barbell-good-morning', [
    ['槓靠穩兩側上斜方肌，肩外握槓', 'Rest the bar securely across your upper traps and grip it outside your shoulders', 'バーを左右の僧帽筋上部に載せ、肩の外側で握る'],
    ['雙膝微彎，臀部向後，軀幹隨髖前傾', 'Keep your knees slightly bent and hinge at the hips, sending them back as your torso tilts forward', '膝を軽く曲げ、お尻を後ろに引きながら股関節から上体を前に倒す'],
    ['全腳掌踩穩，槓隨上背降至低點', 'Keep your feet flat as the bar lowers with your upper back to the bottom position', '足裏全体を床につけたまま、背中の上部と一緒にバーを一番低い位置まで下ろす'],
  ]],
  ['啞鈴羅馬尼亞硬舉', 'dumbbell-romanian-deadlift', [
    ['站直，兩手各持一鈴在腿旁', 'Stand tall with a dumbbell in each hand beside your thighs', 'まっすぐ立ち、両手にダンベルを1個ずつ持って太ももの横に構える'],
    ['臀部往後送，兩鈴沿腿下降', 'Send your hips back and lower both dumbbells along your legs', 'お尻を後ろに引き、両方のダンベルを脚に沿って下ろす'],
    ['髖再往後，背部平直，兩鈴靠近小腿', 'Move your hips farther back, keeping your back flat and the dumbbells close to your shins', '背中をまっすぐに保ちながらお尻をさらに後ろに引き、ダンベルをすねに近づける'],
  ]],
  ['單腿羅馬尼亞硬舉', 'single-leg-dumbbell-romanian-deadlift', [
    ['左腳踩穩，右手持鈴，右腳離地', 'Plant your left foot, hold the dumbbell in your right hand and lift your right foot', '左足で床を踏み、右手にダンベルを持って右足を浮かせる'],
    ['左髖向後移，右腿隨著後伸', 'Move your left hip back as your right leg extends behind you', '左の股関節を後ろに引きながら、右脚を後方に伸ばす'],
    ['左髖移到腳跟後方，右手持鈴靠近左小腿', 'Move your left hip behind your heel, keeping the dumbbell in your right hand close to your left shin', '左の股関節をかかとより後ろに引き、右手のダンベルを左のすねに近づける'],
  ]],
  ['壺鈴擺盪', 'two-hand-kettlebell-swing', [
    ['屈髖後坐，雙手讓壺鈴從大腿間向後擺', 'Hinge at the hips and sit back, swinging the kettlebell back between your thighs with both hands', '股関節を曲げてお尻を後ろに引き、両手でケトルベルを太ももの間から後ろへ振る'],
    ['腳掌踩穩，伸髖帶動壺鈴往前', 'Keep your feet planted and extend your hips to drive the kettlebell forward', '両足で床を踏み、股関節を伸ばす力でケトルベルを前に振り出す'],
    ['站直，壺鈴順勢擺到胸口高度', 'Stand tall and let the kettlebell swing up to chest height', 'まっすぐ立ち、勢いに乗せてケトルベルを胸の高さまで振り上げる'],
  ]],
  ['坐姿腿彎舉', 'seated-leg-curl', [
    ['坐穩對齊膝軸，小腿後側放上滾墊', 'Sit with your knees aligned with the pivot and the backs of your lower legs on the roller', '膝をマシンの回転軸に合わせて座り、ふくらはぎをローラーパッドに載せる'],
    ['大腿留在壓墊下，屈膝帶滾墊向下', 'Keep your thighs under the pad and bend your knees to pull the roller down', '太ももを押さえパッドの下に保ち、膝を曲げてローラーパッドを引き下げる'],
    ['腳跟捲向椅下，背與臀仍貼穩椅墊', 'Curl your heels under the seat, keeping your back and hips against the pads', '背中とお尻をパッドにつけたまま、かかとを座面の下に引き込む'],
  ], 2],
  ['俯臥腿彎舉', 'leg-curl', [
    ['俯臥，腳踝上方抵住滾墊', 'Lie face down with the roller just above your ankles', 'うつ伏せになり、足首のすぐ上をローラーパッドに当てる'],
    ['大腿貼墊，雙膝彎曲帶起滾墊', 'Keep your thighs on the pad and bend both knees to raise the roller', '太ももをパッドにつけたまま、両膝を曲げてローラーパッドを持ち上げる'],
    ['腳跟靠近臀部，控制放回', 'Draw your heels toward your glutes, then lower with control', 'かかとをお尻に近づけ、ゆっくり戻す'],
  ]],
  ['單腳腿彎舉', 'standing-single-leg-curl', [
    ['站姿扶把，左腳踩台、右小腿靠滾墊', 'Stand holding the handles, with your left foot on the step and your right calf against the roller', '立ってハンドルを握り、左足を台に置いて右のふくらはぎをローラーパッドに当てる'],
    ['右膝原位彎曲，把滾墊向後上方帶起', 'Keep your right knee in place as you bend it to lift the roller up and back', '右膝の位置を変えずに曲げ、ローラーパッドを後方へ持ち上げる'],
    ['右腳跟抬高，左腳仍踩穩踏台', 'Raise your right heel, keeping your left foot firmly on the step', '左足をしっかり台につけたまま、右のかかとを高く上げる'],
  ]],
  ['北歐腿彎舉', 'nordic-hamstring-curl', [
    ['雙膝跪墊，腳踝固定在後方軟墊下', 'Kneel on the pad with both ankles secured under the pad behind you', '両膝をマットにつき、両足首を後ろのパッドの下に固定する'],
    ['以膝為軸前傾，肩、髖、膝保持成線', 'Lean forward from your knees, keeping your shoulders, hips and knees in a straight line', '肩、股関節、膝を一直線に保ち、膝を支点に前に倒れる'],
    ['控制身體繼續前降，雙手撐地承接', 'Lower yourself farther forward with control and catch yourself with both hands on the floor', '前にゆっくり体を下ろし、両手を床について体を受け止める'],
  ], 2],
  ['45 度背伸展', '45-degree-back-extension', [
    ['大腿上端貼墊，從髖部折身向下', 'Rest your upper thighs on the pad and hinge forward at your hips', '太ももの付け根をパッドに当て、股関節から上体を折り曲げて下ろす'],
    ['雙腳固定，伸髖抬起軀幹', 'Keep your feet anchored and extend your hips to raise your torso', '両足を固定したまま、股関節を伸ばして上体を起こす'],
    ['肩、髖與腿回到一線', 'Bring your shoulders, hips and legs back into a straight line', '肩、股関節、脚が一直線になる位置に戻す'],
  ], 1],
  ['臀腿抬升', 'glute-ham-raise', [
    ['雙踝固定，軀幹與大腿向前伸平', 'Secure both ankles and extend your torso and thighs forward until level', '両足首を固定し、上体と太ももを前へ水平に伸ばす'],
    ['屈膝將肩、髖和大腿一起抬起', 'Bend your knees to raise your shoulders, hips and thighs together', '膝を曲げ、肩、股関節、太ももを一緒に持ち上げる'],
    ['身體回到近直立，雙膝彎曲', 'Finish nearly upright with both knees bent', '両膝を曲げたまま、体をほぼ垂直に起こす'],
  ], 2],
  ['瑞士球腿彎舉', 'stability-ball-leg-curl', [
    ['肩背支地，抬髖伸腿，腳跟壓球', 'Keep your shoulders and upper back on the floor, lift your hips and press your heels into the ball with straight legs', '肩と背中の上部を床につけ、脚を伸ばしてお尻を上げ、かかとでボールを押す'],
    ['保持橋式，屈膝把球拉向臀部', 'Hold the bridge and bend your knees to draw the ball toward your glutes', 'ブリッジを保ったまま膝を曲げ、ボールをお尻に引き寄せる'],
    ['腳跟收近，膝彎、髖仍抬起', 'Draw your heels in with your knees bent and hips still raised', 'お尻を上げたまま膝を曲げ、かかとを引き寄せる'],
  ]],
  ['停頓硬舉', 'deadlift', [
    ['髖往後、雙膝彎曲，雙手在腿外握槓', 'Send your hips back, bend your knees and grip the bar outside your legs', 'お尻を後ろに引いて両膝を曲げ、脚の外側でバーを握る'],
    ['槓貼腿上升，剛過膝時停住', 'Raise the bar close to your legs and pause just past your knees', 'バーを脚に沿って引き上げ、膝を少し越えたところで止める'],
    ['繼續伸髖伸膝，站直收尾', 'Continue extending your hips and knees to finish standing tall', 'そこから股関節と膝を伸ばし、まっすぐ立つ'],
  ]],
  ['赤字硬舉', 'deficit-deadlift', [
    ['雙腳踩穩低台，向後屈髖握地面的槓', 'Plant both feet on the low platform and hinge at the hips to grip the bar on the floor', '両足を低い台に置き、お尻を後ろに引きながら股関節を曲げて床のバーを握る'],
    ['腳掌推台，槓貼近小腿向上', 'Push through the platform and lift the bar close to your shins', '足裏で台を押し、バーをすねに沿って引き上げる'],
    ['髖膝伸直，槓停在大腿前', 'Straighten your hips and knees with the bar in front of your thighs', '股関節と膝を伸ばし、バーを太ももの前で止める'],
  ], 1],
  ['相撲硬舉', 'sumo-deadlift', [
    ['寬站、腳尖外轉，雙手在兩膝之間握槓', 'Take a wide stance with your toes turned out and grip the bar between your knees', '足を広く開き、つま先を外に向けて両膝の間でバーを握る'],
    ['雙膝對著腳尖，槓靠近身體向上', 'Keep your knees in line with your toes and lift the bar close to your body', '膝をつま先の向きにそろえ、バーを体に沿って引き上げる'],
    ['雙腳維持寬站，髖膝伸直', 'Maintain your wide stance and straighten your hips and knees', '足幅を広く保ったまま、股関節と膝を伸ばす'],
  ], 1],
  ['六角槓硬舉', 'trap-bar-deadlift', [
    ['站在六角框中央，屈髖屈膝握兩側高把', 'Stand in the middle of the hex bar, then bend your hips and knees to grip the high handles', '六角バーの中央に立ち、股関節と膝を曲げて左右の高いハンドルを握る'],
    ['雙腳踩地，髖膝一起伸展', 'Press through both feet and extend your hips and knees together', '両足で床を押し、股関節と膝を同時に伸ばす'],
    ['站直，六角框保持水平', 'Stand tall, keeping the hex bar level', '六角バーを水平に保ち、まっすぐ立つ'],
  ], 2],
  ['槓鈴臀推', 'barbell-hip-thrust', [
    ['肩胛下緣靠凳，雙手穩住髖摺上的槓', 'Rest the lower edges of your shoulder blades on the bench and steady the bar at your hip crease with both hands', '肩甲骨の下端をベンチに当て、股関節の折れ目に載せたバーを両手で支える'],
    ['雙腳踩地，伸髖帶起槓鈴', 'Press your feet into the floor and extend your hips to lift the bar', '両足で床を押し、股関節を伸ばしてバーを持ち上げる'],
    ['肩、髖、膝近成一直線，小腿接近鉛直', 'Bring your shoulders, hips and knees nearly into line, with your shins almost vertical', '肩、股関節、膝をほぼ一直線にそろえ、すねをほぼ垂直にする'],
  ]],
  ['槓鈴臀橋', 'barbell-glute-bridge', [
    ['仰臥屈膝，雙腳踩地，槓墊貼髖摺', 'Lie on your back with knees bent and feet planted, resting the bar pad at your hip crease', '仰向けで膝を曲げて両足を床につけ、バーのパッドを股関節の折れ目に当てる'],
    ['肩背支地，抬髖帶動槓鈴', 'Keep your shoulders and upper back on the floor and lift your hips to raise the bar', '肩と背中の上部を床につけたまま、お尻を上げてバーを持ち上げる'],
    ['肩、髖、膝成斜線，腳跟仍踩穩', 'Form a diagonal line from shoulders to hips to knees, keeping your heels planted', '肩、股関節、膝が斜め一直線に並ぶ位置で、両かかとを床につけておく'],
  ]],
  ['反向弓箭步', 'dumbbell-reverse-lunge', [
    ['雙腳站穩，兩手各持一支啞鈴', 'Stand firmly with a dumbbell in each hand', '両手にダンベルを1個ずつ持ち、両足でしっかり立つ'],
    ['右腳留在原地，左腳向後跨、前掌著地', 'Keep your right foot in place and step back with your left, landing on the ball of the foot', '右足はそのまま、左足を後ろに引いて足裏の前部で着地する'],
    ['兩膝彎曲，左膝靠近地面，右腳全掌踩穩', 'Bend both knees, bringing your left knee toward the floor with your whole right foot planted', '右の足裏全体を床につけたまま両膝を曲げ、左膝を床に近づける'],
  ]],
  ['單腿臀推', 'single-leg-hip-thrust', [
    ['上背靠凳，右腳踩地，左腳抬離地面', 'Rest your upper back on the bench, plant your right foot and lift your left foot off the floor', '背中の上部をベンチに当て、右足を床につけて左足を浮かせる'],
    ['右腳推地把髖抬高，左膝保持彎曲', 'Push through your right foot to raise your hips, keeping your left knee bent', '左膝を曲げたまま、右足で床を押してお尻を持ち上げる'],
    ['右肩、髖、膝接近水平，左腳仍懸空', 'Bring your right shoulder, hip and knee almost level, keeping your left foot off the floor', '右肩、右の股関節、右膝がほぼ水平に並ぶまで上げ、左足は浮かせたままにする'],
  ]],
  ['機械臀推', 'machine-hip-thrust', [
    ['上背靠墊，腳掌踩住踏板，滾墊貼髖摺', 'Rest your upper back on the pad, set your feet on the platform and position the roller at your hip crease', '背中の上部をパッドに当て、両足を台に置き、ローラーパッドを股関節の折れ目に合わせる'],
    ['雙腳踩穩，伸髖推起滾墊與擺臂', 'Keep your feet planted and extend your hips to raise the roller and lever arm', '両足で台を踏み、股関節を伸ばしてローラーパッドとアームを押し上げる'],
    ['髖伸直，滾墊與負重隨擺臂升高', 'Fully extend your hips as the roller and weight rise with the lever arm', '股関節が伸び切ると、ローラーパッドと重りがアームと一緒に高く上がる'],
  ]],
  ['滑輪後踢', 'cable-glute-kickback', [
    ['面向低滑輪扶穩，右腳踝繫上腳帶', 'Face the low pulley, hold on for support and secure the strap around your right ankle', '低い滑車に向かってマシンにつかまり、右足首にストラップを巻く'],
    ['左腳踩穩，從右髖把右腿向後伸', 'Plant your left foot and extend your right leg behind you from the hip', '左足で床を踏み、右脚を股関節から後ろに伸ばす'],
    ['右腳帶動鋼索向後，骨盆保持朝前', 'Pull the cable back with your right foot, keeping your pelvis facing forward', '骨盤を正面に向けたまま、右足でケーブルを後ろに引く'],
  ]],
  ['髖外展機', 'seated-hip-abduction', [
    ['坐穩握把，膝上方的大腿外側貼墊', 'Sit firmly and grip the handles, with the pads against your outer thighs just above the knees', '深く腰掛けてハンドルを握り、膝のすぐ上で太ももの外側をパッドに当てる'],
    ['雙腿從髖部向外推開兩側膝墊', 'Open both legs from the hips to press the knee pads apart', '股関節から両脚を開き、左右の膝パッドを押し広げる'],
    ['雙腳仍踩在腳踏上，骨盆貼穩坐墊', 'Keep both feet on the footrests and your pelvis firmly on the seat', '両足を足台に置いたまま、骨盤を座面に安定させる'],
  ]],
  ['滑輪拉穿', 'cable-pull-through', [
    ['背對低滑輪，髖後送，雙手在腿間握繩', 'Face away from the low pulley, push your hips back and grip the rope between your legs', '低い滑車に背を向け、お尻を後ろに引いて両脚の間でロープを握る'],
    ['雙腳踩穩，伸髖帶動繩索向前', 'Keep your feet planted and extend your hips to draw the rope forward', '両足で床を踏み、股関節を伸ばしてロープを前に引く'],
    ['站直時雙臂仍伸長，繩端靠近大腿', 'Stand tall with your arms still extended and the rope ends close to your thighs', '腕を伸ばしたまままっすぐ立ち、ロープの端を太ももに近づける'],
  ], 1],
  ['反向腿舉', 'reverse-hyperextension', [
    ['軀幹俯臥貼墊，雙踝套帶、腿向下垂', 'Lie face down on the pad, loop the strap around both ankles and let your legs hang', 'うつ伏せで上体をパッドにつけ、両足首にストラップを掛けて脚を垂らす'],
    ['握穩前把，以髖帶雙腿向後上方抬', 'Grip the front handles and lift both legs up and back from the hips', '前のハンドルを握り、股関節から両脚を後方へ持ち上げる'],
    ['腿抬至約與軀幹成線，胸腹仍貼墊', 'Raise your legs roughly in line with your torso, keeping your chest and abdomen on the pad', '胸とお腹をパッドにつけたまま、両脚が上体とほぼ一直線になるまで上げる'],
  ], 2],
  ['槓鈴站姿提踵', 'barbell-standing-calf-raise', [
    ['槓靠上背，前腳掌踩台緣，腳跟略降', 'Rest the bar on your upper back. Place the balls of your feet on the edge and lower your heels slightly', 'バーを背中の上部に担ぎ、両足の指の付け根を台の縁に乗せてかかとを少し下げる'],
    ['膝角不變，提起腳跟至台面高度', 'Keep your knee angle steady and raise your heels level with the platform', '膝の角度を保ち、かかとを台と同じ高さまで上げる'],
    ['繼續提起腳跟，讓槓與身體一起上升', 'Keep raising your heels so your body and the bar rise together', 'さらにかかとを上げ、体とバーを一緒に持ち上げる'],
  ]],
  ['單腳啞鈴提踵', 'single-leg-dumbbell-calf-raise', [
    ['右前腳掌踩台，右手持鈴，左腳懸空', 'Place the ball of your right foot on the platform. Hold a dumbbell in your right hand and lift your left foot clear', '右足の指の付け根を台に乗せ、右手にダンベルを持ち、左足を浮かせる'],
    ['左手輕扶，右腳跟由低位抬起', 'Steady yourself lightly with your left hand and raise your right heel from its low position', '左手を支柱に軽く添え、下げた右かかとを持ち上げる'],
    ['右腳跟提至高點，啞鈴隨身體上升', 'Raise your right heel to the top, letting the dumbbell rise with your body', '右かかとを一番高い位置まで上げ、体と一緒にダンベルを持ち上げる'],
  ]],
  ['站姿提踵機', 'standing-calf-raise-machine', [
    ['雙肩貼墊、前腳掌踩踏板，腳跟略降', 'Set your shoulders against the pads and the balls of your feet on the platform. Lower your heels slightly', '両肩をパッドに当て、両足の指の付け根を台に乗せ、かかとを少し下げる'],
    ['以腳掌推踏板，腳跟與肩墊同步上升', 'Press through the balls of your feet so your heels and the shoulder pads rise together', '足の指の付け根で台を押し、かかとと肩パッドを一緒に上げる'],
    ['腳跟提至高點，雙肩持續貼住肩墊', 'Raise your heels to the top, keeping both shoulders against the pads', '両肩をパッドに当てたまま、かかとを一番高い位置まで上げる'],
  ]],
  ['坐姿提踵', 'seated-calf-raise', [
    ['大腿靠近膝蓋處抵墊，前腳掌踩台、腳跟降低', 'Set the pads on your thighs near your knees. Place the balls of your feet on the platform and lower your heels', '膝に近い太ももにパッドを当て、両足の指の付け根を台に乗せてかかとを下げる'],
    ['以前腳掌為支點，把兩側腳跟抬高', 'Raise both heels, pivoting on the balls of your feet', '足の指の付け根を支点に、両かかとを持ち上げる'],
    ['腳跟抬起，大腿壓墊與掛片隨擺臂升高', 'As your heels rise, the thigh pads and weight plates rise with the lever arm', 'かかとを上げると、太もものパッドとプレートがレバーと一緒に上がる'],
  ]],
  ['單腳坐姿提踵', 'single-leg-seated-calf-raise', [
    ['右前腳掌踩台，右大腿抵墊；左腳放地', 'Set the ball of your right foot on the platform and your right thigh against the pad. Rest your left foot on the floor', '右足の指の付け根を台に乗せ、右太ももをパッドに当て、左足は床に置く'],
    ['左腳留在地面，右腳跟從台邊抬起', 'Keep your left foot on the floor and raise your right heel from the platform edge', '左足を床につけたまま、台の縁から右かかとを持ち上げる'],
    ['右前腳掌仍踩原處，右大腿頂起壓墊', 'Keep the ball of your right foot in place and lift the pad with your right thigh', '右足の指の付け根を動かさず、右太ももでパッドを押し上げる'],
  ]],
  ['腿推機提踵', 'leg-press-calf-raise', [
    ['背靠座墊，雙前掌踩踏板下緣、腳跟放低', 'Rest your back against the pad, place the balls of your feet on the lower edge of the footplate and lower your heels', '背中をパッドにつけ、両足の指の付け根をプレートの下縁に当ててかかとを下げる'],
    ['膝角不變，雙前掌往前推踏板', 'Keep your knee angle steady and press the footplate forward with the balls of both feet', '膝の角度を保ち、両足の指の付け根でプレートを前に押す'],
    ['伸踝抬高腳跟，滑座沿斜軌推遠', 'Extend your ankles to raise your heels and push the sled away along the rails', '足首を伸ばしてかかとを上げ、斜めのレールに沿ってスレッドを押し出す'],
  ]],
  ['單腳腿推機提踵', 'single-leg-leg-press-calf-raise', [
    ['右前掌踩踏板下緣，左膝收起、腳離板', 'Set the ball of your right foot on the lower edge of the footplate. Draw your left knee in and lift that foot clear', '右足の指の付け根をプレートの下縁に当て、左膝を引き寄せて左足を浮かせる'],
    ['右膝維持微彎，用前掌推踏板', 'Keep your right knee slightly bent and press the footplate with the ball of your foot', '右膝を軽く曲げたまま、足の指の付け根でプレートを押す'],
    ['右踝伸展，滑座推遠，左腳仍收起', 'Extend your right ankle to push the sled away, keeping your left foot tucked in', '右足首を伸ばしてスレッドを押し出し、左脚は引き寄せたままにする'],
  ]],
  ['史密斯站姿提踵', 'smith-machine-standing-calf-raise', [
    ['槓靠上背，前腳掌踩台，腳跟略降', 'Rest the bar on your upper back, set the balls of your feet on the platform and lower your heels slightly', 'バーを背中の上部に担ぎ、両足の指の付け根を台に乗せてかかとを少し下げる'],
    ['抬起腳跟，槓沿兩側導軌上升', 'Raise your heels so the bar travels up both guide rails', 'かかとを上げ、左右のガイドレールに沿ってバーを持ち上げる'],
    ['腳跟升至高點，雙膝維持相同角度', 'Raise your heels to the top, keeping your knees at the same angle', '両膝の角度を保ったまま、かかとを一番高い位置まで上げる'],
  ]],
  ['哈克機提踵', 'hack-squat-calf-raise', [
    ['背靠滑座、肩貼墊，雙前掌踩固定踏板下緣', 'Rest your back against the sled and your shoulders against the pads. Set the balls of both feet on the lower edge of the fixed footplate', '背中をスレッドに、両肩をパッドに当て、両足の指の付け根を固定プレートの下縁に乗せる'],
    ['膝保持微彎，腳跟抬起', 'Keep your knees slightly bent and raise your heels', '膝を軽く曲げたまま、かかとを上げる'],
    ['兩前掌持續貼板，伸踝頂起肩軛及滑座', 'Keep the balls of your feet on the plate and extend your ankles to lift the shoulder pads and sled', '足の指の付け根をプレートにつけたまま足首を伸ばし、肩パッドとスレッドを押し上げる'],
  ]],
  ['驢式提踵', 'donkey-calf-raise', [
    ['俯身折髖，後骨盆貼墊，前臂撐穩', 'Hinge forward at the hips, rest the back of your pelvis against the pad and brace on your forearms', '股関節から前傾し、骨盤の後ろをパッドに当てて前腕で体を支える'],
    ['雙膝角度不變，從腳跟低點提踵', 'Keep your knee angle steady and raise your heels from their low position', '両膝の角度を保ち、下げたかかとを持ち上げる'],
    ['前掌踩穩踏台，腳跟升高、髖墊隨之抬升', 'Keep the balls of your feet planted as your heels and the hip pad rise', '足の指の付け根で台をしっかり踏み、かかとと一緒に腰のパッドを上げる'],
  ]],
  ['階梯提踵', 'step-calf-raise', [
    ['雙前腳掌踩梯緣，兩側腳跟略低於階面', 'Set the balls of your feet on the edge of a step, with both heels just below step level', '両足の指の付け根を段の縁に乗せ、かかとを段より少し低くする'],
    ['輕扶欄杆，兩側腳跟抬至階面高度', 'Hold the rail lightly and raise both heels level with the step', '手すりに軽く触れ、両かかとを段と同じ高さまで上げる'],
    ['膝角穩定，雙腳跟繼續向上抬起', 'Keep your knee angle steady and lift both heels higher', '膝の角度を保ち、両かかとをさらに高く上げる'],
  ]],
  ['脛前肌抬起', 'machine-tibialis-raise', [
    ['坐穩，兩腳跟靠托板、腳背置於滾墊下', 'Sit firmly with both heels on the support and the tops of your feet under the roller', '安定して座り、両かかとを台に乗せて足の甲をローラーの下に入れる'],
    ['腳跟有支撐，把前腳掌朝小腿抬起', 'Keep your heels supported and lift the fronts of your feet toward your shins', 'かかとを台に乗せたまま、つま先をすねに向けて引き上げる'],
    ['前腳掌帶起阻力墊，腳跟仍貼著跟托', 'Lift the resistance pad with the fronts of your feet, keeping your heels against the support', 'かかとを台につけたまま、足先でパッドを持ち上げる'],
  ]],
  ['踮腳農夫走路', 'tiptoe-farmers-walk', [
    ['雙手提鈴，腳跟抬起，右腳在前', 'Hold a dumbbell in each hand and raise both heels, with your right foot in front', '左右の手にダンベルを持ち、右足を前にして両かかとを上げる'],
    ['右前腳掌撐地，左腳抬起往前跨', 'Support yourself on the ball of your right foot and step forward with your left', '右足の指の付け根で体を支え、左足を浮かせて前に出す'],
    ['左前腳掌在前方落地，兩腳跟仍抬起', 'Land on the ball of your left foot in front, keeping both heels raised', '左足の指の付け根から前方に着地し、両かかとを上げたままにする'],
  ]],
  ['跳繩', 'jump-rope', [
    ['雙肘靠近身側，用手腕把繩轉過頭頂', 'Keep your elbows close to your sides and turn the rope over your head with your wrists', '両肘を体側に寄せ、手首を使って縄を頭上に回す'],
    ['雙腳一起輕跳，讓繩從腳下通過', 'Hop lightly with both feet together and let the rope pass underneath', '両足で軽く跳び、足の下に縄を通す'],
    ['前腳掌輕落地，手腕繼續把繩帶向身後', 'Land softly on the balls of your feet and keep turning the rope behind you with your wrists', '足の指の付け根から軽く着地し、手首で縄を背中側へ回し続ける'],
  ], 1],
  ['原地彈跳', 'in-place-ankle-hops', [
    ['雙腳與髖同寬，膝踝微彎', 'Stand with your feet hip-width apart and your knees and ankles slightly bent', '足を腰幅に開き、膝と足首を軽く曲げる'],
    ['兩腳同時推地，向上小幅彈起', 'Push off with both feet together for a small upward hop', '両足で同時に床を押し、真上に小さく跳ぶ'],
    ['前腳掌落回原位，膝踝微彎接下一跳', 'Land in place on the balls of your feet, bending your knees and ankles slightly for the next hop', '足の指の付け根から元の位置に着地し、膝と足首を軽く曲げて次のジャンプにつなげる'],
  ], 2],
  ['懸垂直腿抬腿', 'hanging-straight-leg-raise', [
    ['雙手握槓懸吊，兩腿伸長離地', 'Hang from the bar with both hands and your legs straight off the floor', '両手でバーにぶら下がり、両脚を伸ばして床から浮かせる'],
    ['穩住上身，兩腿一起向前抬', 'Keep your upper body steady and raise both legs forward together', '上体を安定させ、両脚をそろえて前に上げる'],
    ['骨盆微捲，雙膝保持伸長', 'Curl your pelvis up slightly, keeping both knees straight', '両膝を伸ばしたまま、骨盤を軽く巻き上げる'],
  ]],
  ['負重卷腹', 'weighted-crunch', [
    ['仰臥屈膝踩穩，雙手扶住胸前槓片', 'Lie on your back with knees bent and feet planted. Hold a weight plate against your chest with both hands', '仰向けで膝を立て、両足を床につけて胸の前のプレートを両手で支える'],
    ['吐氣捲起上背，讓肩胛離墊', 'Exhale and curl your upper back up until your shoulder blades lift off the mat', '息を吐きながら背中の上部を丸め、肩甲骨をマットから浮かせる'],
    ['胸廓靠近骨盆，下背與腳掌仍貼墊', 'Draw your ribs toward your pelvis, keeping your lower back and feet against the mat', '胸郭を骨盤に近づけ、腰と足裏はマットにつけておく'],
  ]],
  ['健腹輪', 'kneeling-ab-wheel-rollout', [
    ['雙膝跪墊，雙手握住輪軸兩側', 'Kneel on the mat and grip the handles on both sides of the wheel', 'マットに両膝をつき、ローラーの軸の両端を握る'],
    ['健腹輪向前滾出，髖與肩一起前移', 'Roll the wheel forward, letting your hips and shoulders move forward together', '腰と肩を一緒に前へ移動させながら、ローラーを前に転がす'],
    ['控制健腹輪滾回膝前，回到跪姿', 'Roll the wheel back under control until it is just in front of your knees and you are kneeling again', 'ローラーをゆっくり膝の前まで引き戻し、元の膝立ちの姿勢に戻る'],
  ], 2],
  ['死蟲', 'dead-bug', [
    ['仰臥，手臂朝上、髖膝彎成直角', 'Lie on your back with your arms pointing up and your hips and knees bent at right angles', '仰向けで両腕を上に伸ばし、股関節と膝を直角に曲げる'],
    ['腰背貼墊，右手與左腿伸遠', 'Keep your lower back on the mat and reach your right arm and left leg away from each other', '腰をマットにつけたまま、右腕と左脚を反対方向に伸ばす'],
    ['回中後換左手與右腿伸遠', 'Return to center, then reach your left arm and right leg away from each other', '中央に戻し、今度は左腕と右脚を反対方向に伸ばす'],
  ], 2],
  ['龍旗', 'dragon-flag', [
    ['雙手抓緊凳頭，上背支撐，髖與雙腿抬高', 'Grip the head of the bench with both hands. Support yourself on your upper back and raise your hips and legs', '両手で頭側のベンチの端を握り、背中の上部で支えて腰と両脚を高く上げる'],
    ['軀幹與腿保持一直線，整體慢慢下放', 'Keep your torso and legs in line and lower them slowly as one unit', '胴体と脚を一直線に保ち、全体をゆっくり下ろす'],
    ['髖仍懸空，在可控制的角度停下', 'Keep your hips off the bench and stop at an angle you can control', '腰を浮かせたまま、姿勢を保てる角度で止める'],
  ], 2],
  ['棒式', 'forearm-plank', [
    ['從跪姿就位，雙肘放在肩下', 'Start on your knees with both elbows directly under your shoulders', '膝をつき、両肘を肩の真下に置く'],
    ['前臂貼墊，一腳向後伸直', 'Rest your forearms on the mat and extend one leg straight back', '前腕をマットにつけ、片脚を後ろへまっすぐ伸ばす'],
    ['雙腳尖撐穩，頭至腳跟成線並保持', 'Brace on the toes of both feet and hold a straight line from head to heels', '両足のつま先で支え、頭からかかとまで一直線に保つ'],
  ]],
  ['側棒式', 'side-plank', [
    ['側躺疊腳，下肘在肩下，前臂貼墊', 'Lie on your side with your feet stacked, your lower elbow under your shoulder and your forearm on the mat', '横向きに寝て両足を重ね、下の肘を肩の真下に置いて前腕をマットにつける'],
    ['以前臂及下腳外緣推地抬髖', 'Press through your forearm and the outer edge of your lower foot to lift your hips', '前腕と下の足の外側で床を押し、腰を持ち上げる'],
    ['肩髖腳成線，骨盆朝前並保持', 'Keep your shoulders, hips and feet in line and hold with your pelvis facing forward', '肩、腰、足を一直線にし、骨盤を正面に向けたまま保つ'],
  ]],
  ['L 坐撐', 'l-sit', [
    ['雙手下壓平行把，屈膝收腿離地', 'Press down on the parallel handles and tuck your knees to lift your feet off the floor', '両手で平行なバーを押し下げ、膝を曲げて引き寄せ、足を床から浮かせる'],
    ['上身撐高，把兩腿向前伸', 'Keep your torso lifted and extend both legs forward', '上体を高く支えたまま、両脚を前に伸ばす'],
    ['雙腿伸直到近水平，維持 L 形', 'Straighten both legs until nearly horizontal and hold the L shape', '両脚をほぼ水平に伸ばし、L字を保つ'],
  ]],
  ['滑輪卷腹', 'kneeling-cable-crunch', [
    ['面向高滑輪跪下，繩端握在頭旁', 'Kneel facing the high pulley and hold the rope ends beside your head', '高い位置のプーリーに向かって膝をつき、ロープの両端を頭の横で握る'],
    ['髖留在膝上方，肋骨向骨盆捲近', 'Keep your hips above your knees and curl your ribs toward your pelvis', '腰を膝の真上に保ち、上体を丸めて肋骨を骨盤に近づける'],
    ['肘朝大腿，緩慢展開回位', 'Point your elbows toward your thighs, then slowly uncurl to the starting position', '肘を太ももに向け、ゆっくり上体を伸ばして元の姿勢に戻る'],
  ]],
  ['機械卷腹', 'machine-abdominal-crunch', [
    ['坐穩踏地，手握肩墊前的把手', 'Sit with your feet planted and grip the handles in front of the shoulder pads', '安定して座り、足裏を床につけて肩パッドの前のハンドルを握る'],
    ['腹部收縮，肩墊隨上身向前下方走', 'Contract your abs so the shoulder pads move forward and down with your torso', '腹筋を縮め、上体と一緒に肩パッドを斜め前下方に動かす'],
    ['胸骨捲向腹部，控制機械臂回位', 'Curl your breastbone toward your abdomen, then guide the machine arm back to the start', '胸骨をお腹に近づけるように体を丸め、マシンのアームをゆっくり元に戻す'],
  ]],
  ['帕洛夫推', 'pallof-press', [
    ['側對滑輪，雙手在胸前握把', 'Stand side-on to the pulley and hold the handle at your chest with both hands', 'プーリーに対して横向きに立ち、胸の前でハンドルを両手で握る'],
    ['沿正前方推出，胸口與骨盆朝前', 'Press straight out in front, keeping your chest and pelvis facing forward', '胸と骨盤を正面に向けたまま、ハンドルをまっすぐ前に押し出す'],
    ['雙臂伸出定住，再收回胸前', 'Pause with both arms extended, then bring the handle back to your chest', '両腕を伸ばして一度止め、胸の前に引き戻す'],
  ]],
  ['地雷管旋轉', 'landmine-rotation', [
    ['雙手握槓端，轉向一側髖旁', 'Hold the end of the bar with both hands and turn toward one hip', '両手でバーの端を握り、片側の腰の横へ体をひねる'],
    ['槓端向上畫弧，經過身體正前方', 'Sweep the end of the bar up in an arc across the front of your body', 'バーの端で上向きの弧を描き、体の正面を通す'],
    ['轉向另一側髖旁，膝與腳尖跟轉', 'Turn toward the opposite hip, letting your knees and toes turn with you', '反対側の腰の横へひねり、膝とつま先も同じ方向に向ける'],
  ], 1],
  ['手提箱走路', 'single-arm-farmer-carry', [
    ['右手在身側提鈴，左掌輕放側腹', 'Hold the dumbbell at your right side and rest your left palm lightly on your flank', '右手でダンベルを体側に持ち、左手のひらを脇腹に軽く添える'],
    ['右腳向前跨，雙肩保持水平', 'Step forward with your right foot, keeping your shoulders level', '両肩の高さをそろえたまま、右足を前に出す'],
    ['右腳在前落地，軀幹仍直立', 'Plant your right foot in front, keeping your torso upright', '右足を前に着き、上体をまっすぐに保つ'],
  ]],
  ['雙手農夫走路', 'dumbbell-farmers-walk', [
    ['兩手各提一鈴，身體站直，左腳在前', 'Stand tall with a dumbbell in each hand and your left foot in front', '両手にダンベルを1個ずつ持ち、左足を前にしてまっすぐ立つ'],
    ['左腳支撐，右腳往前跨', 'Support yourself on your left foot and step forward with your right', '左足で体を支え、右足を前に出す'],
    ['右腳落地，兩鈴留在身側', 'Plant your right foot, keeping both dumbbells at your sides', '右足を着き、ダンベルを両脇に保つ'],
  ]],
  ['壺鈴倒提走', 'single-arm-kb-rack-carry', bottomsUpCarryFrames],
  ['懸吊', 'dead-hang', [
    ['雙腳踩凳，雙手覆握單槓', 'Stand with both feet on the step and take an overhand grip on the bar', '台に両足を乗せ、両手でバーを順手に握る'],
    ['伸直雙臂，一腳先離凳', 'Straighten both arms and lift one foot off the step', '両腕を伸ばし、まず片足を台から浮かせる'],
    ['雙腳懸空，穩住身體持續握槓', 'With both feet off the step, steady your body and maintain your grip', '両足を台から離し、体を安定させてバーを握り続ける'],
  ]],
  ['單手懸吊', 'single-arm-dead-hang', [
    ['雙腳踩凳，單手覆握單槓', 'Stand with both feet on the step and grip the bar overhand with one hand', '台に両足を乗せ、片手でバーを順手に握る'],
    ['移重到握槓側，一腳先離凳', 'Shift your weight to the gripping side and lift one foot off the step', 'バーを握った側に体重を移し、まず片足を台から浮かせる'],
    ['雙腳懸空，空手放鬆垂在身側', 'With both feet off the step, let your free arm hang loosely at your side', '両足を台から離し、空いた腕は力を抜いて体側に下ろす'],
  ]],
  ['毛巾懸吊', 'towel-dead-hang', [
    ['一條毛巾跨槓，雙手各握一端', 'Drape a towel over the bar and grip one end in each hand', 'タオルを1枚バーに掛け、左右の手で片端ずつ握る'],
    ['保持握緊，移重讓一腳離凳', 'Grip firmly and shift your weight to lift one foot off the step', 'しっかり握ったまま体重を移し、片足を台から浮かせる'],
    ['兩腳離凳，雙臂伸長穩住身體', 'Lift both feet off the step and steady your body with your arms extended', '両足を台から離し、両腕を伸ばして体を安定させる'],
  ]],
  ['槓鈴靜態握持', 'barbell-static-hold', [
    ['雙手正握，拇指繞住槓身', 'Grip the bar overhand with both hands, wrapping your thumbs around it', '両手でバーを順手に握り、親指をバーに回す'],
    ['站直，雙臂伸長持槓在大腿前', 'Stand tall with your arms straight and hold the bar in front of your thighs', 'まっすぐ立ち、両腕を伸ばして太ももの前でバーを持つ'],
    ['保持槓高與站姿，計時握住', 'Hold for time, keeping your posture and the bar height steady', '姿勢とバーの高さを保ち、時間を計りながら握り続ける'],
  ]],
  ['粗握架上拉', 'thick-grip-rack-pull', [
    ['槓在膝下安全臂上，髖後推握住粗套', 'Set the bar on the safety arms below knee height. Push your hips back and grasp the thick grips', '膝より低いセーフティーバーにバーベルを置き、腰を後ろに引いて太いグリップを握る'],
    ['手臂伸長，髖膝伸展讓槓離架', 'Keep your arms straight and extend your hips and knees to lift the bar off the rack', '腕を伸ばしたまま股関節と膝を伸ばし、バーをラックから浮かせる'],
    ['站直持槓，再沿腿放回安全臂', 'Stand tall with the bar, then lower it along your legs onto the safety arms', 'バーを持ってまっすぐ立ち、脚に沿ってセーフティーバーまで下ろす'],
  ], 2],
  ['捏片', 'plate-pinch', [
    ['兩片光滑面朝外，手從上方張開', 'Set two plates with the smooth faces out and open your hand over them', '2枚のプレートの滑らかな面を外側に向け、上から手を開いて構える'],
    ['拇指和四指各壓住一側片面', 'Press your thumb against one face and your four fingers against the other', '片面を親指で、反対の面を残りの4本の指で押さえる'],
    ['捏緊提離檯面，手腕保持平直', 'Pinch the plates tightly and lift them off the surface, keeping your wrist straight', 'プレートをしっかりつまみ、手首をまっすぐに保って台から持ち上げる'],
  ]],
  ['槓鈴腕彎舉', 'barbell-wrist-curl', [
    ['掌心向上握槓，雙腕伸出凳緣並下放', 'Grip the bar palms up and let your hands hang down past the bench edge', '手のひらを上にしてバーを握り、両手首をベンチの端から出して下げる'],
    ['前臂貼凳，雙腕帶槓回到水平', 'Keep your forearms on the bench and curl your wrists until your hands are level', '前腕をベンチにつけたまま手首を曲げ、両手が水平になるまでバーを持ち上げる'],
    ['向掌心側屈腕，將槓捲高', 'Flex your wrists toward your palms to curl the bar higher', '両手首を手のひら側に曲げ、バーをさらに高く巻き上げる'],
  ]],
  ['反向腕彎舉', 'reverse-wrist-curl', [
    ['掌心向下握槓，雙腕越過凳緣下垂', 'Grip the bar palms down and let your hands hang past the bench edge', '手のひらを下にしてバーを握り、両手首をベンチの端から出して垂らす'],
    ['指節向上，將手背提回水平', 'Lead with your knuckles and lift the backs of your hands to level', '指の付け根を上に向け、両手の甲を水平まで持ち上げる'],
    ['伸腕抬高手背，前臂仍貼凳', 'Extend your wrists to lift the backs of your hands higher, keeping your forearms on the bench', '前腕をベンチにつけたまま手首を反らし、手の甲をさらに高く上げる'],
  ]],
  ['啞鈴腕彎舉', 'single-arm-dumbbell-wrist-curl', [
    ['單手掌心向上持鈴，前臂靠凳、腕下放', 'Hold a dumbbell in one hand, palm up. Rest your forearm on the bench and lower your hand', '片手で手のひらを上にしてダンベルを持ち、前腕をベンチに乗せて手首を下げる'],
    ['穩住前臂，手掌連同啞鈴回到水平', 'Keep your forearm steady and lift your palm and the dumbbell back to level', '前腕を動かさず、ダンベルと一緒に手のひらを水平まで持ち上げる'],
    ['將啞鈴朝掌心側捲起，再慢慢放回', 'Curl the dumbbell toward your palm, then lower it slowly', '手のひら側に手首を曲げてダンベルを巻き上げ、ゆっくり下ろす'],
  ]],
  ['橈側偏舉', 'radial-deviation', [
    ['拇指朝上握短柄，讓配重端向前傾', 'Hold the short handle with your thumb up and let the weighted end tip forward', '親指を上にして短い柄を握り、重りのある先端を前に傾ける'],
    ['前臂側緣貼凳，拇指帶配重端回正', 'Rest the side of your forearm on the bench and lead with your thumb to bring the weight upright', '前腕の側面をベンチにつけ、親指から動かして重りを垂直に戻す'],
    ['手朝拇指側小幅抬起，配重端回擺', 'Tilt your hand slightly toward your thumb so the weighted end swings back', '親指側へ手を少し持ち上げ、重りのある先端を手前に傾ける'],
  ]],
  ['腕滾輪', 'wrist-roller', [
    ['雙手握滾軸兩側，負重懸在繩下', 'Grip both sides of the roller with the weight hanging from the rope', '両手でローラーの両側を握り、ロープの先に重りをつるす'],
    ['雙手交替轉軸，把繩捲上軸身', 'Alternate hands to turn the roller and wind the rope around the shaft', '左右の手で交互にローラーを回し、軸にロープを巻き取る'],
    ['繩越捲越短，負重升高，再慢慢放下', 'As the rope winds up, the weight rises. Then lower it slowly', 'ロープが短くなるにつれて重りが上がる。その後ゆっくり下ろす'],
  ], 2],
  ['握力器', 'hand-gripper', [
    ['一柄靠拇指根部，四指環住另一柄', 'Rest one handle against the base of your thumb and wrap your four fingers around the other', '片方の柄を親指の付け根に当て、もう一方を残りの4本の指で握る'],
    ['屈指帶動外柄，兩柄的間距縮小', 'Bend your fingers to pull the outer handle in and narrow the gap', '指を曲げて外側の柄を引き寄せ、2本の柄の間を狭める'],
    ['握至兩柄末端接觸，再控制張開', 'Squeeze until the handle ends touch, then open them under control', '柄の先端が触れるまで握り、ゆっくり開く'],
  ], 2],
];

// 縮圖裁切自 thumbFrame 那一格：左、上、寬（高 = 寬 × 54 / 44），單位同原圖 viewBox 0 0 120 146。
const thumbCrops = {
  '45-degree-back-extension': [1, 20.47, 107], 'alternating-dumbbell-curl': [11.16, 10.5, 103.69], 'anderson-front-squat': [11.38, 13.8, 101.04], 'arnold-press': [19.25, 5.75, 107.76],
  'barbell-curl': [14.62, 10.5, 105.52], 'barbell-drag-curl': [7.12, 9, 105.52], 'barbell-floor-press': [0, 9.53, 119.45], 'barbell-glute-bridge': [16.75, 11.35, 99.25],
  'barbell-good-morning': [23.2, 22.5, 93.09], 'barbell-hip-thrust': [6.25, 16.72, 101.5], 'barbell-preacher-curl': [15.9, 22.75, 88.2], 'barbell-row': [12.25, 22.63, 88],
  'barbell-standing-calf-raise': [-11.12, 1.5, 112.24], 'barbell-static-hold': [9.88, 10, 103.48], 'barbell-wrist-curl': [1, 1.84, 118], 'bayesian-cable-curl': [4.5, 7.06, 107.25],
  'bench-dip': [9.25, 24.84, 87.25], 'bench-press': [1.62, 2, 116.76], 'bent-over-dumbbell-reverse-fly': [4.5, 0.56, 112.75], 'cable-curl': [10.65, 6.25, 110.2],
  'cable-glute-kickback': [5.75, 14.89, 103.25], 'cable-lateral-raise': [3.75, 3.24, 112.25], 'cable-pull-through': [10.5, 33.36, 94.75], 'chest-dip': [11.66, 34.25, 90.97],
  'chest-supported-row': [10.34, 30, 76.51], 'chin-up': [26.75, 6.63, 91.25], 'close-grip-bench-press': [4.75, 34.28, 96.5], 'close-grip-lat-pulldown': [8.12, 4.5, 107.76],
  'concentration-curl': [12.75, 14.82, 97.25], 'db-bulgarian-split-squat': [5.2, 30.54, 94.7], 'dead-bug': [10.14, 4.25, 111.22], 'dead-hang': [2.36, 3, 114.28],
  'deadlift': [9.04, 11.9, 101.12], 'decline-barbell-press': [5.25, 15.72, 105.6], 'deficit-deadlift': [12.75, 42.2, 95], 'diamond-push-up': [3, 13.2, 111.5],
  'donkey-calf-raise': [9.89, 0, 111.22], 'dragon-flag': [1.75, 21.73, 94.75], 'dumbbell-bench-press': [18.65, 34.86, 84.6], 'dumbbell-farmers-walk': [13, 14.25, 102.26],
  'dumbbell-fly': [8.5, 28.84, 111.2], 'dumbbell-lateral-raise': [6, 4.01, 111], 'dumbbell-reverse-lunge': [15.15, 39.75, 77.2], 'dumbbell-romanian-deadlift': [28.67, 46.5, 71.91],
  'dumbbell-step-up': [7.79, 9.5, 105.93], 'dumbbell-triceps-kickback': [12.75, 25.69, 94], 'dumbbell-walking-lunge': [42.5, 32.75, 79.24], 'ez-bar-curl': [5.06, 12, 102.87],
  'face-pull': [-1.15, 1.5, 115.3], 'forearm-plank': [0.25, 6.91, 118.5], 'front-squat': [15, 36.48, 89.25], 'glute-ham-raise': [0.75, 19.13, 93.5],
  'goblet-squat': [24.4, 49.5, 68.44], 'hack-squat-calf-raise': [1.25, -5.49, 118.75], 'hack-squat': [4.5, -2.58, 114], 'half-kneeling-dumbbell-press': [3.42, -2.25, 110.41],
  'hammer-curl': [13.08, 10.5, 104.09], 'hand-gripper': [5.67, 22.75, 93.91], 'hanging-knee-raise': [16.44, 0.3, 75.17], 'hanging-straight-leg-raise': [12, -9.78, 88.25],
  'high-bar-back-squat': [16.25, 37.66, 88.75], 'high-to-low-cable-fly': [-1, 6.44, 109], 'in-place-ankle-hops': [5.76, 2.25, 108.98], 'incline-barbell-press': [5.05, 24.42, 109.6],
  'incline-db-press': [8.1, 26.4, 87.76], 'incline-dumbbell-curl': [11.75, 21.64, 86.75], 'incline-dumbbell-triceps-extension': [5.5, 20.81, 107.25], 'incline-prone-y-raise': [-1.83, 0, 115.91],
  'inverted-row-overhand': [1.99, 3, 100.02], 'inverted-row': [0.5, 27.74, 98], 'inverted-row-underhand': [0.24, 3, 100.02], 'jm-press': [-1.63, 0, 113.26],
  'jump-rope': [16.41, 13.75, 100.43], 'kneeling-ab-wheel-rollout': [2, 28.9, 115.25], 'kneeling-cable-crunch': [5.68, 0.5, 112.65], 'l-sit': [16, 21.2, 95],
  'landmine-press': [10.5, 11.7, 108.25], 'landmine-rotation': [3.9, 4.75, 112.44], 'lat-pulldown': [3.5, 0.27, 117.5], 'leg-curl': [14.85, 10.57, 99.3],
  'leg-extension': [3.5, 4.15, 104.25], 'leg-press-calf-raise': [1, -2.01, 109], 'leg-press': [-1, -4.18, 116], 'low-bar-squat': [19.05, 41.99, 85.7],
  'low-to-high-cable-fly': [-1, 6.44, 109], 'lying-barbell-triceps-extension': [1, -2.38, 115.5], 'machine-abdominal-crunch': [10.25, 26.92, 97.5], 'machine-hip-thrust': [1.5, 18.29, 105.25],
  'machine-lateral-raise': [12.25, 9.27, 106.5], 'machine-preacher-curl': [2.64, 11.5, 105.72], 'machine-row': [7, 20.82, 99.5], 'machine-shoulder-press': [3.34, 2, 108.57],
  'machine-tibialis-raise': [11.95, 1, 112.85], 'nordic-hamstring-curl': [0.25, 17.08, 111.5], 'one-arm-dumbbell-row': [6.5, 34.41, 91], 'overhead-dumbbell-triceps-extension': [26.38, 9.5, 108.98],
  'overhead-rope-triceps-extension': [2.9, 2.75, 115.7], 'pallof-press': [0.04, 12.5, 105.93], 'pause-squat': [10, 28.32, 105], 'pec-deck-fly': [7.16, 5.8, 106.54],
  'pendlay-row': [8, 18.55, 103], 'pendulum-squat': [7.25, 25.93, 95.25], 'plate-pinch': [7.31, -1.75, 108.37], 'pull-up': [18.26, 5.8, 83.48],
  'push-press': [3.49, 2.25, 111.02], 'push-up': [3.75, 22.11, 114.55], 'rack-pull': [12.95, 12.75, 104.09], 'radial-deviation': [1, 1.84, 118],
  'reverse-barbell-curl': [13.62, 10.5, 105.52], 'reverse-hyperextension': [16.75, 24.39, 97.75], 'reverse-pec-deck': [5.25, 16.37, 101.25], 'reverse-wrist-curl': [1, 1.84, 118],
  'romanian-deadlift': [26.39, 47.75, 74.96], 'rope-hammer-curl': [3.46, 6.25, 111.83], 'rope-triceps-pushdown': [2.58, 8.75, 111.83], 'safety-bar-squat': [-1.35, 0, 110.2],
  'seated-cable-row': [2, 8.39, 114.25], 'seated-calf-raise': [12.81, 1, 111.63], 'seated-dumbbell-press': [4.54, 5.5, 108.17], 'seated-hip-abduction': [8.25, 12.36, 103.5],
  'seated-leg-curl': [12, 15.27, 97.75], 'seated-machine-chest-press': [12.2, 12.37, 91.75], 'seated-machine-triceps-dip': [6.75, 7.75, 104.5], 'side-plank': [0.25, 3.16, 118.5],
  'single-arm-cable-pushdown': [5.56, 1.25, 111.63], 'single-arm-dead-hang': [2.36, 3, 114.28], 'single-arm-dumbbell-preacher-curl': [16.06, 23, 87.39], 'single-arm-dumbbell-wrist-curl': [1, 1.84, 118],
  'single-arm-farmer-carry': [8.36, 19.4, 95.37], 'single-arm-kb-rack-carry': [6.59, 5.3, 108.17], 'single-arm-lat-pulldown': [-0.82, 4.75, 107.15], 'single-arm-overhead-dumbbell-extension': [0.86, 4.75, 112.04],
  'single-leg-dumbbell-calf-raise': [19.13, 2.75, 110], 'single-leg-dumbbell-romanian-deadlift': [12, 32.26, 102.25], 'single-leg-hip-thrust': [9.5, 5.69, 101.75], 'single-leg-leg-press-calf-raise': [1, -1.55, 108.25],
  'single-leg-seated-calf-raise': [9.72, 1, 116.31], 'smith-incline-press': [9.9, 12.75, 99.4], 'smith-machine-squat': [7.58, 16, 100.83], 'smith-machine-standing-calf-raise': [-8.94, 3.25, 111.63],
  'spider-curl': [4.75, 17.88, 96.75], 'stability-ball-leg-curl': [26, 17.03, 91], 'standing-calf-raise-machine': [20.73, 6.75, 109.8], 'standing-press': [3.98, 0.75, 112.04],
  'standing-single-leg-curl': [9.56, 9.5, 106.13], 'step-calf-raise': [-10.21, 1.75, 111.43], 'stiff-leg-deadlift': [14, 42.99, 90.25], 'straight-arm-pulldown': [7.25, 7.25, 106.74],
  'straight-bar-triceps-pushdown': [5.79, 5.5, 111.43], 'sumo-deadlift': [7.75, 34.43, 104], 't-bar-row': [2.75, 26.2, 89.5], 'thick-grip-rack-pull': [12.19, 10, 105.11],
  'tiptoe-farmers-walk': [10.46, 2.75, 106.33], 'towel-dead-hang': [2.38, 2.75, 114.48], 'trap-bar-deadlift': [9.5, 24.38, 99], 'triceps-dip': [5.75, 19.25, 99],
  'two-hand-kettlebell-swing': [25.89, 11.5, 102.46], 'weighted-crunch': [2.75, 6.85, 115.75], 'wide-grip-upright-row': [4.5, 4.13, 110], 'wrist-roller': [1.75, -16.24, 116.5],
  'zercher-squat': [11.25, 28.87, 95.75],
};

const byName = new Map();
export const figureStrings = {};
for (const [name, slug, frames, thumbFrame = 3] of figures) {
  const [x, y, width] = thumbCrops[slug];
  byName.set(name, { slug, thumbFrame, thumbCrop: [x, y, width, Math.round(width * 5400 / 44) / 100], captions: frames.map(([chinese]) => chinese) });
  for (const [chinese, english, japanese] of frames) {
    figureStrings[chinese] = [english, japanese];
  }
}

export const exerciseFigureNames = Object.freeze([...byName.keys()]);

export function exerciseFigure(name) {
  return byName.get(name);
}
