// RGB Settings, Custom RGB Editor, and Rhythm Sync Editor.
export const VI_LIGHTING: Record<string, string> = {
  'Choose a profile, edit your keys, then use Save to profile. Wait for readback confirmation; a failed save keeps your edits available for retry.':
    'Chọn hồ sơ, chỉnh các phím rồi nhấn Lưu vào hồ sơ. Đợi xác nhận đọc lại; nếu lưu thất bại, các thay đổi được giữ lại để thử lại.',
  'Custom Effects, Rhythm Sync and Gamepad need the Windows background service. Open Settings > Background Service for setup. Gamepad also requires ViGEmBus.':
    'Custom Effects, Rhythm Sync và Gamepad cần ứng dụng nền Windows. Mở Cài đặt > Ứng dụng nền để thiết lập. Gamepad còn cần ViGEmBus.',
  'Lighting preview': 'Xem trước ánh sáng',
  Breathing: 'Nhịp thở',
  Starry: 'Ánh sao',
  'Key Ripples': 'Gợn sóng phím',
  Raindrops: 'Mưa',
  Snowflakes: 'Bông tuyết',
  Windmill: 'Cối xay',
  'Light Wave': 'Sóng sáng',
  Waterfall: 'Thác nước',
  Bloom: 'Nở sáng',
  'Per-key Color': 'Màu từng phím',
  'Color Cycle': 'Chuyển màu',
  Bounce: 'Nảy sáng',
  'Aurora Wave': 'Sóng cực quang',
  'Tide Flux': 'Sóng thủy triều (Tide Flux)',
  'Soft Ripple': 'Gợn sóng tâm (Soft Ripple)',
  'Snipping Storm': 'Lốc xoáy (Snipping Storm)',
  'Rotating Compass': 'La bàn xoay 360°',
  'Butterfly Wave': 'Sóng cánh bướm',
  'Radial Iris': 'Nhịp thở & đồng tử',
  '3-Zone Sine': 'Sóng sin 3 vùng',
  'Dual Sine Ribbon': 'Dải sóng sin kép',
  'Color Wipe': 'Màn quét đổi màu',
  'Sine Snake': 'Rắn lượn sóng sin',
  'Smooth Flow': 'Dòng chảy mượt (Smooth Flow)',
  'Starry Shimmer': 'Bầu trời sao lấp lánh',
  'Digital Rain': 'Mưa ma trận (Digital Rain)',
  'Bouncing Orb': 'Quả cầu nảy 2D',
  'Reactive Key': 'Phản hồi phím đơn',
  'Reactive Cross': 'Phản hồi chữ thập 3×3',
  'Reactive Laser': 'Phản hồi tia laser ngang',
  'Reactive Ripple': 'Phản hồi sóng lan toàn phím',
  'Gaming Preset 1 (WASD)': 'Cấu hình Game 1 (WASD)',
  'Gaming Preset 2 (MOBA)': 'Cấu hình Game 2 (MOBA)',
  'Gaming Preset 3 (RTS)': 'Cấu hình Game 3 (RTS)',
  'Gaming Preset 4 (MMO)': 'Cấu hình Game 4 (MMO)',
  'User Custom Preset': 'Cấu hình màu người dùng',
  'WIN 68 HE MAX Effects': 'Hiệu ứng WIN 68 HE MAX',
  'Reverse direction': 'Đảo chiều hiệu ứng',
  'Color slot': 'Ô màu phần cứng',
  Red: 'Đỏ',
  Green: 'Xanh lá',
  Yellow: 'Vàng',
  Blue: 'Xanh dương',
  Purple: 'Tím',
  Cyan: 'Xanh lơ',
  White: 'Trắng',
  'Preview uses WIN 68 HE MAX firmware v1.1.4 (XSYD 0x18 / 0x2A) integer RGB & HSV calculations.':
    'Xem trước mô phỏng chính xác từng bit thuật toán RGB & HSV số nguyên của firmware WIN 68 HE MAX v1.1.4 (XSYD 0x18 / 0x2A).',
  'Keyboard connected (WebHID XSYD 0x2A)': 'Đã kết nối bàn phím (WebHID XSYD 0x2A)',
  'Local preview · connect WIN 68 HE MAX to stream live':
    'Xem trước cục bộ · kết nối WIN 68 HE MAX để truyền trực tiếp',
  'Streaming Custom RGB': 'Đang truyền Custom RGB trực tiếp',
  'Output: Rhythm': 'Đang chạy Rhythm',
  'Using onboard lighting': 'Đang dùng onboard',
  'Try effect': 'Thử hiệu ứng',
  'Change effect': 'Đổi hiệu ứng',
  'Choose effect': 'Chọn hiệu ứng',
  'Use Try effect to simulate presses. Start Custom for actual analog feedback.':
    'Dùng Thử hiệu ứng để mô phỏng nhấn phím. Bật Custom để nhận phản hồi analog thực tế.',
  'Brush HEX color': 'Mã HEX màu cọ',
  'Start Custom': 'Bắt đầu Custom',
  'Joining running Custom…': 'Đang đồng bộ Custom đang chạy…',
  'Custom configuration changed in another editor. Your draft was preserved.':
    'Cấu hình Custom đã đổi ở cửa sổ khác. Bản nháp của bạn được giữ lại.',
  'Click or type to simulate a press. Start Custom for actual analog feedback.':
    'Nhấp hoặc gõ để mô phỏng nhấn phím. Bật Custom để nhận phản hồi analog thực tế.',
  'RGB Settings': 'Cài đặt RGB',
  'Hall Debounce': 'Hall Debounce',
  'Hall debounce': 'Hall debounce',
  'A device setting failed. See the device panel for details.':
    'Một cài đặt thiết bị đã thất bại. Xem bảng thiết bị để biết chi tiết.',
  'Firmware Hall-switch debounce (feature zone 24). Leave it off for the most direct Hall response unless you specifically need filtering.':
    'Debounce cho switch Hall trong firmware (feature zone 24). Nên để tắt để có phản hồi Hall trực tiếp nhất, trừ khi bạn thật sự cần lọc nhiễu.',
  'When enabled, selected keys dynamically activate and reset based on press and release movement.':
    'Khi bật, các phím đã chọn sẽ kích hoạt và reset động theo chuyển động nhấn/thả.',
  'Loading RGB preview…': 'Đang tải xem trước RGB…',
  'OpenAula interface preferences. Every option on this page has an immediate UI effect.':
    'Tùy chọn giao diện OpenAula. Mọi thay đổi trên trang này có hiệu lực ngay lập tức.',
  'Select keys directly on the keyboard preview, then assign your installed switch profile from the list below for optimal accuracy.':
    'Chọn phím trực tiếp trên bàn phím xem trước, sau đó gán hồ sơ switch đã lắp từ danh sách bên dưới để đạt độ chính xác tốt nhất.',
  'Media and audio': 'Media và âm thanh',
  'Rapid Trigger enabled': 'Đã bật Rapid Trigger',
  'Custom Effects': 'Hiệu ứng tùy chỉnh',
  'Onboard Effects': 'Hiệu ứng trên bàn phím',
  'Key lighting': 'Đèn phím',
  'Side lighting': 'Đèn cạnh',
  Brightness: 'Độ sáng',
  Color: 'Màu',
  Multicolor: 'Đa màu',
  'Select keys above, choose a color, then apply it. Black turns LEDs off.':
    'Chọn phím ở trên, chọn màu rồi áp dụng. Màu đen sẽ tắt LED.',
  'Apply color': 'Áp dụng màu',
  'This draft has an unrecognized brightness value. Choose a supported level before saving this zone.':
    'Bản nháp này có mức sáng không nhận diện được. Hãy chọn mức được hỗ trợ trước khi lưu vùng này.',
  'Preview uses firmware V3.20 RGB calculations. Screen colors may differ from the LEDs.':
    'Xem trước dùng phép tính RGB của firmware V3.20. Màu trên màn hình có thể khác LED thực tế.',
  'Base effect': 'Hiệu ứng nền',
  'Effect selection': 'Chọn hiệu ứng',
  'Base color': 'Màu nền',
  'Base effects use the existing firmware V3.20 color engine.':
    'Hiệu ứng nền sử dụng engine màu hiện có của firmware V3.20.',
  'The base effect controls its own colors. Select Per-key Color to use painted key colors.':
    'Hiệu ứng nền tự điều khiển màu. Chọn Per-key Color để dùng màu đã tô cho từng phím.',
  'Service RGB runs the keyboard effects and streams the same colors back to this preview. AP, RT and other profile settings remain available through the service. Side LEDs retain their onboard effect.':
    'RGB service chạy hiệu ứng trên bàn phím và stream cùng màu về phần xem trước. AP, RT và các cài đặt hồ sơ khác vẫn dùng được qua service. LED cạnh giữ hiệu ứng onboard.',
  'ENABLED ON': 'ĐÃ BẬT TRÊN',
  'Effect color': 'Màu hiệu ứng',
  Upward: 'Lên',
  Downward: 'Xuống',
  Outward: 'Hướng ra',
  Inward: 'Hướng vào',
  Clockwise: 'Theo chiều kim đồng hồ',
  Counterclockwise: 'Ngược chiều kim đồng hồ',
  Neon: 'Neon',
  Radar: 'Radar',
  Twinkle: 'Lấp lánh',
  Cross: 'Chữ thập',
  'Speed Respond': 'Theo tốc độ gõ',
  'Auto Ripple': 'Sóng lan tự động',
  Striation: 'Sọc màu',
  Fireworks: 'Pháo hoa',
  'Simulation preview': 'Xem trước mô phỏng',
  'Effect timing and patterns are simulated.': 'Tốc độ và hình dạng hiệu ứng là mô phỏng.',
  'KZ preview simulates the WIN68 HE effect catalog.':
    'Bản xem trước KZ mô phỏng danh sách hiệu ứng của WIN68 HE.',
  'Hardware verification pending': 'Đang chờ xác minh trên phần cứng',
  'RGB change verified on keyboard': 'Đã đọc lại và xác nhận thay đổi RGB trên bàn phím',
  'Keyboard RGB is already set': 'RGB trên bàn phím đã ở đúng cấu hình',
  'Could not verify the RGB change on the keyboard':
    'Chưa xác nhận được thay đổi RGB trên bàn phím',
  'Background color': 'Màu nền',
  'Click a key or focus the preview and type.':
    'Bấm vào phím hoặc đưa tiêu điểm vào bản xem trước rồi gõ.',
  'Animation is paused because your system prefers reduced motion.':
    'Hiệu ứng tạm dừng vì hệ thống của bạn ưu tiên giảm chuyển động.',
  'Base brightness': 'Độ sáng nền',
  'Base effect color': 'Màu hiệu ứng nền',
  'Onboard lighting · Changes are applied with Save.':
    'Đèn onboard · Thay đổi được áp dụng bằng nút Lưu.',
  'Build a base and blend your own RGB effects.':
    'Tạo lớp nền và phối các hiệu ứng RGB của riêng bạn.',
  'Lighting zone': 'Vùng chiếu sáng',
  'RGB mode': 'Chế độ RGB',
  'effects stored on your keyboard': 'hiệu ứng được lưu trên bàn phím',
  'Unrecognized onboard mode {mode}. It is preserved until you select another effect.':
    'Chế độ onboard {mode} không nhận diện được. Giá trị này sẽ được giữ nguyên cho tới khi bạn chọn hiệu ứng khác.',
  'RGB service is off. The editor mode changed; start the service to update keyboard LEDs.':
    'RGB service đang tắt. Chế độ editor đã đổi; hãy chạy service để cập nhật LED trên bàn phím.',
  'Per-key color': 'Màu từng phím',
  '18 illustrative side LEDs': '18 LED cạnh minh họa',
  'Add an effect': 'Thêm hiệu ứng',
  'Apply streams the key effects through the background app.':
    'Áp dụng sẽ truyền hiệu ứng phím qua ứng dụng nền.',
  Audio: 'Âm thanh',
  'Audio level': 'Mức âm thanh',
  'Audio source': 'Nguồn âm thanh',
  'Base lighting is dark': 'Ánh sáng nền đang tối',
  'Color mode': 'Chế độ màu',
  Colors: 'Màu sắc',
  'Effect parameters': 'Thông số hiệu ứng',
  'If the service stays offline after Allow, open OpenAula.exe again. For open-hero68.pages.dev, use an app build that supports this website. Close other keyboard configuration apps if the keyboard cannot connect.':
    'Nếu dịch vụ vẫn offline sau khi Cho phép, mở lại OpenAula.exe. Với open-hero68.pages.dev, hãy dùng bản ứng dụng hỗ trợ website này. Đóng các ứng dụng cấu hình bàn phím khác nếu bàn phím không kết nối được.',
  'Joining running Rhythm…': 'Đang tham gia Rhythm đang chạy…',
  'Keep your Custom RGB running, even after closing the browser.':
    'Giữ Custom RGB chạy ngay cả khi đã đóng trình duyệt.',
  'Key rhythm': 'Nhịp phím',
  'Lighting is dark': 'Đèn đang tối',
  'Multicolor palette': 'Bảng màu nhiều màu',
  'Open Custom Effects': 'Mở Custom Effects',
  Palette: 'Bảng màu',
  'RGB brightness': 'Độ sáng RGB',
  'RGB speed': 'Tốc độ RGB',
  'Requires firmware with live side rhythm support': 'Cần firmware hỗ trợ nhịp đèn cạnh trực tiếp',
  Rhythm: 'Nhịp',
  'Rhythm Sync': 'Rhythm Sync',
  'Rhythm brightness': 'Độ sáng Rhythm',
  'Rhythm release time': 'Thời gian release của Rhythm',
  'Rhythm sensitivity': 'Độ nhạy Rhythm',
  'Run and apply your effects': 'Chạy ứng dụng và áp dụng hiệu ứng',
  'Run the background app to use Custom Effects, or try a preview.':
    'Chạy ứng dụng nền để dùng Custom Effects, hoặc thử xem trước.',
  'Run the background app to use Rhythm Sync, or try a preview.':
    'Chạy ứng dụng nền để dùng Rhythm Sync, hoặc thử xem trước.',
  'Saving keyboard configuration · lighting paused': 'Đang lưu cấu hình bàn phím · tạm dừng đèn',
  'Side LED output': 'Đầu ra LED cạnh',
  'Side LEDs retain onboard lighting': 'LED cạnh giữ hiệu ứng onboard',
  'Side lights keep their onboard effect.': 'Đèn cạnh giữ hiệu ứng onboard.',
  'Side rhythm': 'Nhịp đèn cạnh',
  'Side rhythm is not yet verified on HERO68. Choose Leave onboard to play on the keys.':
    'Nhịp đèn cạnh chưa được xác minh trên HERO68. Chọn giữ onboard để hiệu ứng chỉ chạy trên các phím.',
  'Single color': 'Một màu',
  'Spectrum sensitivity': 'Độ nhạy phổ',
  'Spectrum spatial radius': 'Bán kính làm mượt phổ',
  'Start Rhythm': 'Bắt đầu Rhythm',
  'Synthetic audio': 'Âm thanh mô phỏng',
  'System audio · Live rhythm lighting.': 'Âm thanh hệ thống · đèn theo nhịp trực tiếp.',
  'The app is running. Connect your keyboard to apply effects.':
    'Ứng dụng đang chạy. Hãy kết nối bàn phím để áp dụng hiệu ứng.',
  'This firmware does not support live side rhythm. Keys keep playing with the last supported settings.':
    'Firmware này không hỗ trợ nhịp đèn cạnh trực tiếp. Các phím vẫn chạy với cài đặt được hỗ trợ gần nhất.',
  'This keyboard firmware does not support live side rhythm. The side LEDs keep their onboard effect.':
    'Firmware bàn phím này không hỗ trợ nhịp đèn cạnh trực tiếp. LED cạnh sẽ giữ hiệu ứng onboard.',
  'USB completion is not LED readback. Physical light latency needs a hardware measurement.':
    'USB hoàn tất không đồng nghĩa LED đã sáng thực tế. Muốn đo độ trễ ánh sáng vật lý cần thiết bị đo.',
  'Update the Windows app to 0.3.0 or later to use Rhythm Sync, or try a preview.':
    'Cập nhật ứng dụng Windows lên 0.3.0 trở lên để dùng Rhythm Sync, hoặc thử xem trước.',
  'Use Multicolor': 'Dùng nhiều màu',
  'Use onboard lighting': 'Dùng hiệu ứng onboard',
  '{count} effects stored on your keyboard': '{count} hiệu ứng được lưu trên bàn phím',
  'Choose Per-key Color to paint individual keys.': 'Chọn Per-key Color để tô màu từng phím.',
  'Select keys on the keyboard preview, then choose a calibration profile for your installed switches. The keyboard reports its saved profile IDs; it does not detect the physical switch model.':
    'Chọn các phím trên bản xem trước, sau đó chọn hồ sơ hiệu chuẩn phù hợp với switch đang lắp. Bàn phím chỉ báo ID hồ sơ đã lưu; nó không tự nhận diện mẫu switch vật lý.',
  'A wave of sound travels across the keys.': 'Một làn sóng âm thanh chạy qua các phím.',
  'Blooming Passion': 'Hoa nở',
  'Flowers of light bloom from changing centers.': 'Những bông sáng nở ra từ các tâm thay đổi.',
  'Update the background app to use this rhythm mode.': 'Cập nhật app nền để dùng chế độ nhịp này.',
  'Dynamic Spectrum': 'Phổ động',
  'Spectrum Bars': 'Cột phổ',
  'Frequency equalizer stretched across 16 log-spaced bands.':
    'Equalizer tần số trải trên 16 dải chia theo log.',
  'Audio Marquee': 'Chữ chạy âm thanh',
  'A wrapping band fills up the rows with the music level.':
    'Dải sáng cuộn vòng và phủ lên các hàng theo mức âm lượng.',
  'Radial Chase': 'Đuổi hình tròn',
  'A light front rolls outward from the centre.': 'Mặt sáng lăn ra từ tâm bàn phím.',
  'Loop 18 slots': 'Vòng 18 ô',
  'Peak-hold meter': 'Mét giữ đỉnh',
  'Far-end meter': 'Mét đầu xa',
  'Clear the key LEDs while side rhythm continues.':
    'Tắt LED phím trong khi nhịp đèn cạnh vẫn tiếp tục.',
  'Pressure Wave': 'Sóng áp lực',
  'Faster strikes emit brighter waves, then settle while held. Strike strength is estimated from Hall motion.':
    'Nhấn càng nhanh tạo sóng càng sáng, sau đó ổn định khi giữ. Cường độ nhấn được ước tính từ chuyển động Hall.',
  'A moving band sweeps back and forth. Multicolor flows through a spectrum with smooth turns.':
    'Một dải sáng quét qua lại. Chế độ đa màu chuyển sắc liên tục và đổi hướng nhẹ nhàng.',
  Ripple: 'Gợn sóng',
  'Travel controls the brightness of a fixed area around each key.':
    'Hành trình phím điều khiển độ sáng của vùng cố định quanh mỗi phím.',
  Synthwave: 'Synthwave',
  'A press leaves a hot core that cools through the palette like glowing metal, with a soft halo on nearby keys.':
    'Mỗi lần nhấn để lại lõi nóng sáng, nguội dần qua bảng màu như kim loại nung đỏ, với quầng sáng mềm lan sang các phím lân cận.',
  'Soft rings bloom from the center on every beat, with a stronger accent on the first beat of each bar. Set the tempo in BPM.':
    'Các vòng sáng mềm nở ra từ tâm theo từng nhịp, nhấn mạnh hơn ở nhịp đầu mỗi ô nhịp. Đặt tốc độ theo BPM.',
  'Audio endpoint timestamps ahead of the capture clock were excluded':
    'Đã loại các timestamp của thiết bị âm thanh vượt trước đồng hồ capture',
  'Rhythm color': 'Màu Rhythm',
  'It is preserved until you select another effect.':
    'Cài đặt này sẽ được giữ nguyên cho tới khi bạn chọn hiệu ứng khác.',
  'Tachyon Mode uses 8000 Hz polling and turns off key and side lighting. Custom Effects, Rhythm Sync and automatic Hall polling are paused. The background app stays open. Hall Stream and Visual Feedback you enable remain available.':
    'Tachyon dùng polling 8000 Hz và tắt toàn bộ đèn phím, đèn cạnh. Custom Effects, Rhythm Sync và Hall tự động cho hiệu ứng sẽ dừng. Ứng dụng nền vẫn mở. Hall Stream và phản hồi trực quan bạn chủ động bật vẫn dùng được.',
  'RGB is paused while Tachyon Mode is enabled.': 'RGB đang tạm dừng khi bật chế độ Tachyon.',
  'Key and side lighting, Custom Effects and Rhythm Sync are off. Turn off Tachyon Mode to use RGB again.':
    'Đèn phím, đèn cạnh, Custom Effects và Rhythm Sync đã tắt. Tắt chế độ Tachyon để dùng lại RGB.',
  'Update RGB service to share Hall samples with the web.':
    'Cập nhật dịch vụ RGB để chia sẻ dữ liệu Hall với trang web.',
  'Dynamic Wave': 'Sóng động (Dynamic Wave)',
  'Trigger Response': 'Phản hồi chữ thập (Trigger Response)',
  'Trigger RGB': 'Bảng màu Trigger',
  'Wave width': 'Độ rộng sóng',
  'Cross width': 'Độ rộng chữ thập',
  'Top Left': 'Trên Trái',
  Top: 'Trên',
  'Top Right': 'Trên Phải',
  Left: 'Trái',
  Center: 'Tâm (Center)',
  Right: 'Phải',
  'Bottom Left': 'Dưới Trái',
  Bottom: 'Dưới',
  'Bottom Right': 'Dưới Phải',
  'Multi-directional color waves across 9 directions (including radial Center) with seamless circular palette transitions.':
    'Sóng màu đa hướng hỗ trợ 9 hướng (bao gồm sóng xuyên tâm Center) với chuyển sắc vòng tròn mượt mà.',
  'Each key press launches a smooth cross-shaped row and column wave that cycles through the palette and blends additively.':
    'Mỗi lần nhấn phím phát ra sóng chữ thập dọc theo hàng và cột, xoay vòng bảng màu và hòa trộn cộng dồn mượt mà.',
  'Multi-directional color waves across all 9 directions. Add FX layers for key reactions.':
    'Sóng màu đa hướng trên toàn bộ 9 hướng. Thêm các lớp FX để tạo phản hồi theo phím nhấn.'
};
