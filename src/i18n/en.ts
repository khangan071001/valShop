/**
 * Bảng dịch tiếng Anh. Khóa = chuỗi tiếng Việt nguyên văn trong code (kể cả {tham số}).
 * Thiếu khóa → hiển thị tiếng Việt.
 */
export const EN: Record<string, string> = {
  // Chung (dùng ở nhiều màn hình)
  'Thử lại': 'Retry',
  'THỬ LẠI': 'RETRY',
  'Lỗi': 'Error',
  'Hủy': 'Cancel',
  'Xóa': 'Delete',
  'Skin mới': 'New skin',
  'Người chơi': 'Player',
  '✓ ĐÃ CÓ': '✓ OWNED',
  'LÀM MỚI SAU': 'RESETS IN',
  '{n} ngày trước': '{n}d ago',

  // Tab & tiêu đề màn hình (app/(tabs)/_layout.tsx, app/_layout.tsx)
  'Cửa hàng': 'Shop',
  'Chợ Đêm': 'Night Market',
  'Kho skin': 'Arsenal',
  'Lịch sử': 'History',
  'Hồ sơ': 'Profile',
  'Đăng nhập Riot': 'Riot Sign-in',
  'Quay lại': 'Back',
  'Cửa hàng phụ kiện': 'Accessory Store',
  'Lịch sử đấu': 'Match History',
  'Battle Pass & Nhiệm vụ': 'Battle Pass & Missions',
  'Cài đặt': 'Settings',

  // Lỗi Riot / API (api/riotAuth.ts, api/riotClient.ts, api/riotEndpoints.ts, api/valorantApi.ts)
  'Phiên Riot đã hết hạn, vui lòng đăng nhập lại.': 'Your Riot session has expired. Please sign in again.',
  'Không đọc được token từ Riot. Vui lòng thử lại.': 'Couldn\'t read the token from Riot. Please try again.',
  'Không đọc được cookie phiên (ssid). Vui lòng thử lại.': 'Couldn\'t read the session cookie (ssid). Please try again.',
  'Không kết nối được tới máy chủ Riot.': 'Couldn\'t connect to Riot servers.',
  'Chưa đăng nhập tài khoản Riot.': 'Not signed in to a Riot account.',
  'Không tìm thấy dữ liệu — kiểm tra lại khu vực (shard).': 'No data found — check your region (shard).',
  'Riot đang giới hạn yêu cầu, thử lại sau ít phút.': 'Riot is rate-limiting requests. Try again in a few minutes.',
  'Lỗi Riot {status}{code}.': 'Riot error {status}{code}.',
  'Đã xảy ra lỗi không xác định.': 'An unknown error occurred.',
  'Không có dữ liệu rank.': 'No rank data available.',

  // Khu vực (constants/riotHeaders.ts — SHARD_LABEL)
  'Châu Á - TBD (Việt Nam)': 'Asia-Pacific (Vietnam)',
  'Bắc Mỹ': 'North America',
  'Châu Âu': 'Europe',
  'Hàn Quốc': 'Korea',

  // Đăng nhập (app/(auth)/login.tsx, components/LoginGate.tsx)
  'KHU VỰC': 'REGION',
  'Tự động': 'Auto',
  'Đang xác thực với Riot…': 'Verifying with Riot…',
  'Đăng nhập thất bại': 'Sign-in failed',
  'Bạn đăng nhập trực tiếp trên trang chính thức của Riot. Ứng dụng không bao giờ thấy mật khẩu của bạn.':
    'You sign in directly on Riot\'s official page. The app never sees your password.',
  'Đăng nhập tài khoản Riot để xem dữ liệu của bạn.': 'Sign in with your Riot account to see your data.',
  'ĐĂNG NHẬP RIOT': 'SIGN IN WITH RIOT',

  // Shop (app/(tabs)/index.tsx, components/BundleBanner.tsx, components/CountdownTimer.tsx)
  'Shop VALORANT hôm nay': 'Today\'s VALORANT Shop',
  'Không chia sẻ được': 'Couldn\'t share',
  'Vui lòng thử lại sau.': 'Please try again later.',
  'CỬA HÀNG': 'SHOP',
  '⇪ Chia sẻ': '⇪ Share',
  'SKIN HẰNG NGÀY': 'DAILY SKINS',
  'Skin mới — đang chờ cập nhật dữ liệu': 'New skin — waiting for data update',
  'Mua bằng Kingdom Credits ›': 'Buy with Kingdom Credits ›',
  'CHỢ ĐÊM ĐANG MỞ': 'NIGHT MARKET IS OPEN',
  'Lật 6 thẻ giảm giá ›': 'Flip 6 discount cards ›',
  'GÓI NỔI BẬT': 'FEATURED BUNDLE',
  'CÒN': 'ENDS IN',
  '{days}n {time}': '{days}d {time}',

  // Chợ Đêm (app/(tabs)/night-market.tsx, components/NightMarketCard.tsx)
  'CHỢ ĐÊM ĐANG ĐÓNG': 'NIGHT MARKET IS CLOSED',
  'Chợ Đêm chỉ mở vài lần mỗi năm. App sẽ hiển thị ngay khi Riot mở lại.':
    'The Night Market only opens a few times a year. It will show up here as soon as Riot reopens it.',
  'KẾT THÚC SAU': 'ENDS IN',
  'Lật tất cả': 'Flip all',
  'CHỢ ĐÊM': 'NIGHT MARKET',
  'NHẤN ĐỂ LẬT': 'TAP TO FLIP',

  // Phụ kiện (app/accessories.tsx, components/ItemTile.tsx — KIND_LABEL, services/assetMapper.ts)
  'Hiện chưa có phụ kiện nào được bán.': 'No accessories are on sale right now.',
  'SỐ DƯ': 'BALANCE',
  'Phụ kiện': 'Accessories',
  'Skin súng': 'Weapon skin',
  'Móc khóa': 'Gun buddy',
  'Thẻ người chơi': 'Player card',
  'Hình xịt': 'Spray',
  'Danh hiệu': 'Player title',
  'Vật phẩm': 'Item',
  'Vật phẩm không xác định': 'Unknown item',

  // Kho skin (app/(tabs)/arsenal.tsx)
  'Không tải được dữ liệu. Kiểm tra kết nối mạng.': 'Couldn\'t load data. Check your network connection.',
  'Đang tải kho skin lần đầu…': 'Loading the skin library for the first time…',
  '{n} skin': '{n} skins',
  ' · đã có {owned}/{total}': ' · owned {owned}/{total}',
  ' · đang đồng bộ…': ' · syncing…',
  'Tìm skin hoặc súng…': 'Search skins or weapons…',
  '✓ Đã có': '✓ Owned',
  'Chưa có': 'Not owned',
  'Mọi bậc': 'All tiers',
  'Mọi súng': 'All weapons',
  'Không tìm thấy skin phù hợp.': 'No matching skins found.',

  // Chi tiết skin (app/skin/[uuid].tsx — gồm LEVEL_ITEM_LABEL)
  'Không tìm thấy skin.': 'Skin not found.',
  '✓ Đã sở hữu': '✓ Owned',
  ' · đã nâng cấp {owned}/{total} cấp': ' · upgraded {owned}/{total} levels',
  'BIẾN THỂ MÀU': 'VARIANTS',
  'CẤP ĐỘ NÂNG CẤP': 'UPGRADE LEVELS',
  'VIDEO HIỆU ỨNG': 'EFFECT VIDEO',
  'Không có video cho lựa chọn này.': 'No video for this selection.',
  'Cơ bản': 'Base',
  'Hiệu ứng hình ảnh': 'Visual Effects',
  'Hoạt ảnh': 'Animation',
  'Đòn kết liễu': 'Finisher',
  'Âm thanh': 'Sound Effects',
  'Hiệu ứng hạ gục': 'Kill Effect',
  'Bộ đếm hạ gục': 'Kill Counter',
  'Băng rôn hạ gục': 'Kill Banner',
  'Biến hình': 'Transformation',
  'Cảm biến nhịp tim & bản đồ': 'Heartbeat & Map Sensor',
  'Hoạt ảnh cá': 'Fish Animation',
  'Kiểm tra & hạ gục': 'Inspect & Kill',
  'Top Frag': 'Top Frag',
  'Đổi nhạc': 'Song Shuffle',
  'Đổi phe Công/Thủ': 'Attacker/Defender Swap',
  'Ngẫu nhiên': 'Randomizer',
  'Lồng tiếng': 'Voiceover',

  // Lịch sử shop (app/(tabs)/history.tsx — gồm WEEKDAYS)
  'HÔM NAY': 'TODAY',
  '♥ Có skin Wishlist': '♥ Has Wishlist skin',
  'Theo ngày': 'By day',
  'Thống kê': 'Stats',
  'Chưa có ngày nào shop xuất hiện skin trong Wishlist.': 'No day yet where the shop had a skin from your Wishlist.',
  'Chưa có lịch sử. Shop sẽ được tự động lưu mỗi ngày khi bạn mở app hoặc khi tác vụ nền chạy.':
    'No history yet. Your shop is saved automatically every day when you open the app or when the background task runs.',
  'CN': 'Sun',
  'T2': 'Mon',
  'T3': 'Tue',
  'T4': 'Wed',
  'T5': 'Thu',
  'T6': 'Fri',
  'T7': 'Sat',

  // Thống kê shop (components/ShopStats.tsx)
  'Chưa có dữ liệu. Thống kê sẽ xuất hiện sau vài ngày app ghi lại shop.':
    'No data yet. Stats will appear after the app has recorded your shop for a few days.',
  'Ngày đã ghi': 'Days recorded',
  'Skin khác nhau': 'Unique skins',
  'TB giá / ngày': 'Avg price / day',
  'Từ {first} đến {latest} · {offers} lượt skin': 'From {first} to {latest} · {offers} skin offers',
  'WISHLIST — LẦN CUỐI XUẤT HIỆN': 'WISHLIST — LAST SEEN',
  'Wishlist trống.': 'Your Wishlist is empty.',
  '{count} lần · {when}': '{count}× · {when}',
  'hôm nay': 'today',
  'Chưa thấy ({n} ngày)': 'Not seen ({n} days)',
  'BẬC HIẾM TRONG SHOP': 'RARITY IN SHOP',
  'XUẤT HIỆN NHIỀU NHẤT': 'MOST FREQUENT',

  // Hồ sơ (app/(tabs)/profile.tsx, components/AccountSwitcher.tsx, RankCard, CollectionCard, LoadoutGrid)
  'HỒ SƠ': 'PROFILE',
  '⚙ Cài đặt': '⚙ Settings',
  'LỊCH SỬ ĐẤU': 'MATCH HISTORY',
  'KDA, bản đồ, đặc vụ ›': 'KDA, maps, agents ›',
  'Cấp độ & nhiệm vụ ›': 'Levels & missions ›',
  'VÍ': 'WALLET',
  'BỘ SƯU TẬP SKIN': 'SKIN COLLECTION',
  'TRANG BỊ HIỆN TẠI': 'CURRENT LOADOUT',
  '＋ Thêm': '＋ Add',
  'Không rõ': 'Unknown',
  '{delta} trận gần nhất': '{delta} last match',
  'Act này: {wins} thắng / {games} trận': 'This Act: {wins} wins / {games} games',
  ' · Hạng #{rank}': ' · Rank #{rank}',
  '/ {total} skin ({percent}%)': '/ {total} skins ({percent}%)',
  ' · {n} skin nâng cấp tối đa': ' · {n} fully upgraded',
  'Xem bộ sưu tập trong Arsenal ›': 'View collection in Arsenal ›',
  'Cấp {n}': 'Level {n}',
  'Mặc định': 'Default',

  // Battle Pass & nhiệm vụ (app/contracts.tsx — gồm MISSION_GROUP)
  'NHIỆM VỤ NGÀY': 'DAILY MISSIONS',
  'NHIỆM VỤ TUẦN': 'WEEKLY MISSIONS',
  'Nhiệm vụ': 'Mission',
  'Cấp {level}/{max} · tổng {xp} XP': 'Level {level}/{max} · {xp} XP total',
  'Lên cấp {level}: {progress} / {needed} XP': 'To level {level}: {progress} / {needed} XP',
  '✓ Đã hoàn thành': '✓ Completed',
  'Không tìm thấy Battle Pass của Act hiện tại.': 'No Battle Pass found for the current Act.',
  'HỢP ĐỒNG ĐANG KÍCH HOẠT': 'ACTIVE CONTRACT',
  'Làm mới sau': 'Resets in',

  // Lịch sử đấu (app/matches.tsx — gồm RESULT_STYLE, services/matches.ts — QUEUE_LABEL)
  'THẮNG': 'VICTORY',
  'THUA': 'DEFEAT',
  'HÒA': 'DRAW',
  '{n} phút trước': '{n}m ago',
  '{n} giờ trước': '{n}h ago',
  'Bản đồ': 'Map',
  'Trận': 'Matches',
  'Tỉ lệ thắng': 'Win rate',
  'Chưa có trận nào gần đây.': 'No recent matches.',
  'Cạnh tranh': 'Competitive',
  'Thường': 'Unrated',
  'Siêu Tốc': 'Swiftplay',
  'Spike Rush': 'Spike Rush',
  'Đấu Tử Chiến': 'Deathmatch',
  'Đấu Đội': 'Team Deathmatch',
  'Leo Thang': 'Escalation',
  'Premier': 'Premier',
  'Bản đồ mới': 'New Map',
  'Nhân Bản': 'Replication',
  'Ném Tuyết': 'Snowball Fight',
  'Tùy chỉnh': 'Custom',

  // Cài đặt (app/settings.tsx)
  'NGÔN NGỮ': 'LANGUAGE',
  'Đang tải dữ liệu game theo ngôn ngữ mới…': 'Downloading game data in the new language…',
  'Không tải được dữ liệu game theo ngôn ngữ mới. Dữ liệu cũ vẫn được giữ nguyên.':
    'Couldn\'t download game data in the new language. Your existing data has been kept.',
  'Chưa có quyền thông báo': 'Notifications not allowed',
  'Hãy bật thông báo cho ứng dụng trong Cài đặt iOS.': 'Please enable notifications for this app in iOS Settings.',
  'Để sau': 'Later',
  'Mở Cài đặt': 'Open Settings',
  'Đã kiểm tra': 'Checked',
  'Shop hôm nay không có skin nào trong Wishlist.': 'Today\'s shop has no skins from your Wishlist.',
  'Có skin trùng!': 'Wishlist match!',
  'Shop hôm nay có skin trong Wishlist, nhưng thông báo đang bị tắt.':
    'Today\'s shop has a skin from your Wishlist, but notifications are turned off.',
  'Đã cập nhật': 'Updated',
  'Dữ liệu phiên bản {version}.': 'Data version {version}.',
  'Không tải được dữ liệu từ valorant-api.com. Dữ liệu cũ vẫn được giữ nguyên.':
    'Couldn\'t download data from valorant-api.com. Your existing data has been kept.',
  'Xóa lịch sử shop': 'Clear shop history',
  'Toàn bộ lịch sử shop của tài khoản này sẽ bị xóa vĩnh viễn và không thể khôi phục.':
    'All shop history for this account will be permanently deleted and cannot be recovered.',
  'Đăng xuất': 'Sign out',
  'Xóa token của {account} khỏi Keychain của thiết bị này?': 'Remove {account}\'s token from this device\'s Keychain?',
  'Đăng xuất tất cả': 'Sign out of all',
  'Xóa token của mọi tài khoản khỏi Keychain và xóa cookie đăng nhập Riot trong WebView?':
    'Remove tokens for all accounts from the Keychain and clear Riot sign-in cookies in the WebView?',
  'KHU VỰC (TÀI KHOẢN ĐANG DÙNG)': 'REGION (ACTIVE ACCOUNT)',
  'THÔNG BÁO WISHLIST': 'WISHLIST ALERTS',
  'Báo khi shop có skin yêu thích': 'Notify when the shop has a wishlisted skin',
  'Kiểm tra sau 07:05 sáng (giờ VN) · {count} skin trong Wishlist':
    'Checks after 07:05 AM (Vietnam time) · {count} skins in Wishlist',
  'Kiểm tra ngay': 'Check now',
  'Tải shop hôm nay và so với Wishlist': 'Load today\'s shop and compare with your Wishlist',
  'Làm mới ứng dụng trong nền đang bị tắt (Cài đặt › Cài đặt chung › Làm mới ứng dụng trong nền). App vẫn kiểm tra mỗi khi bạn mở.':
    'Background App Refresh is off (Settings › General › Background App Refresh). The app still checks whenever you open it.',
  'iOS tự quyết định thời điểm chạy tác vụ nền nên thông báo có thể đến muộn hơn 07:05. App cũng tự kiểm tra mỗi lần bạn mở.':
    'iOS decides when background tasks run, so alerts may arrive later than 07:05. The app also checks every time you open it.',
  'DỮ LIỆU': 'DATA',
  'Làm mới dữ liệu skin': 'Refresh skin data',
  'Phiên bản {version} · cập nhật {date}': 'Version {version} · updated {date}',
  'TÀI KHOẢN': 'ACCOUNTS',
  ' · đang dùng': ' · active',
  '＋ Thêm tài khoản': '＋ Add account',

  // Wishlist & thông báo (components/WishlistButton.tsx, services/wishlistAlert.ts)
  'Bỏ khỏi Wishlist': 'Remove from Wishlist',
  'Thêm vào Wishlist': 'Add to Wishlist',
  'Skin trong Wishlist': 'Wishlist skin',
  '{n} skin bạn thích đang được bán!': '{n} skins you want are on sale!',
  'Skin bạn thích đang được bán!': 'A skin you want is on sale!',
  ' (có trong Chợ Đêm)': ' (in the Night Market)',

  // Widget màn hình chính (services/widgetSync.ts)
  'Mở app để tải shop hôm nay': 'Open the app to load today\'s shop',
  'Mở app để làm mới': 'Open the app to refresh',

  // Phiên hết hạn (app/_layout.tsx)
  'Phiên đăng nhập hết hạn': 'Session expired',
  'Tài khoản {account} đã bị đăng xuất. Vui lòng đăng nhập lại.': '{account} has been signed out. Please sign in again.',

  // Tab Yêu thích (app/(tabs)/favorites.tsx) + lối tắt Lịch sử trong Cửa hàng
  'Yêu thích': 'Favorites',
  'YÊU THÍCH': 'FAVORITES',
  'Chưa thấy trong shop': 'Not seen in your shop yet',
  'Đang bán hôm nay!': 'On sale today!',
  'Lần cuối trong shop: {n} ngày trước': 'Last in shop: {n}d ago',
  '🔔 Báo lúc 7h sáng khi shop có các skin này': '🔔 You get a 7 AM alert when your shop has these skins',
  '🔕 Thông báo đang tắt — bấm để bật trong Cài đặt': '🔕 Alerts are off — tap to turn them on in Settings',
  'Chưa có skin yêu thích. Nhấn ♡ trên skin trong Kho skin để thêm.': 'No favorites yet. Tap ♡ on a skin in the Arsenal to add it.',
  'MỞ KHO SKIN': 'OPEN ARSENAL',
  '🕘 Lịch sử shop': '🕘 Shop history',
  'Các ngày trước & thống kê': 'Past days & stats',
  'Lịch sử shop': 'Shop History',
  'Shop được tự lưu mỗi ngày': 'Your shop is saved automatically every day',

  // Bộ lọc Kho skin (app/(tabs)/arsenal.tsx, components/ArsenalFilterSheet.tsx)
  'Xóa tìm kiếm': 'Clear search',
  'Bộ lọc': 'Filters',
  'Lọc': 'Filter',
  'Xóa hết': 'Clear all',
  'Đóng': 'Close',
  'BỘ LỌC': 'FILTERS',
  'SỞ HỮU': 'OWNERSHIP',
  'Tất cả': 'All',
  'Đăng nhập Riot để lọc theo skin đã có.': 'Sign in with Riot to filter by owned skins.',
  'BẬC HIẾM': 'RARITY',
  'LOẠI SÚNG': 'WEAPON',
  'Xóa bộ lọc': 'Reset',
  'XEM {n} SKIN': 'SHOW {n} SKINS',
  'Súng lục': 'Sidearms',
  'Tiểu liên': 'SMGs',
  'Shotgun': 'Shotguns',
  'Súng trường': 'Rifles',
  'Bắn tỉa': 'Snipers',
  'Súng máy': 'Machine guns',
  'Cận chiến': 'Melee',

  // Shop (thiết kế lại)
  'đến': 'up to',

  // Lịch sử đấu (thiết kế lại)
  '{w}T · {l}B': '{w}W · {l}L',
  'PHONG ĐỘ': 'FORM',
  'Chơi vài trận rồi kéo xuống để làm mới.': 'Play a few matches, then pull down to refresh.',

  // Trang bị (Hồ sơ)
  'Chưa trang bị skin nào — đang dùng toàn bộ súng mặc định.': 'No skins equipped — every weapon uses its default skin.',
};
