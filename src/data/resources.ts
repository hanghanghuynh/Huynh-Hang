/**
 * Danh mục nguồn dữ liệu thị trường (VN & Quốc tế) và Tài liệu đào tạo / Căn cứ phân tích.
 */

export interface SourceLink {
  name: string;
  url?: string;
  description: string;
}

export interface SourceGroup {
  id: string;
  title: string;
  items: SourceLink[];
}

export const MARKET_SOURCES: SourceGroup[] = [
  {
    id: "vn-official",
    title: "Cơ quan quản lý & Sở giao dịch tại Việt Nam (Nguồn dữ liệu gốc)",
    items: [
      {
        name: "HOSE",
        url: "https://www.hsx.vn/",
        description: "Dữ liệu giao dịch, công bố thông tin doanh nghiệp niêm yết, danh sách cảnh báo/hạn chế ký quỹ, khối ngoại sàn TP.HCM.",
      },
      {
        name: "HNX",
        url: "https://hnx.vn/hoi-dap.html",
        description: "Dữ liệu cổ phiếu niêm yết HNX, sàn UPCoM, thị trường phái sinh và đấu thầu trái phiếu Chính phủ.",
      },
      {
        name: "CBIS Portal – HNX",
        url: "https://cbonds.hnx.vn/",
        description: "Chuyên trang chính thức tra cứu phát hành, mua lại trước hạn và tình trạng thanh toán trái phiếu doanh nghiệp riêng lẻ.",
      },
      {
        name: "UBCKNN (SSC)",
        url: "https://ssc.gov.vn/",
        description: "Văn bản pháp quy, xử phạt vi phạm công bố thông tin, cấp phép quỹ và chính sách thị trường vốn.",
      },
      {
        name: "Ngân hàng Nhà nước (SBV)",
        url: "http://www.sbv.gov.vn/",
        description: "Chính sách tiền tệ, lãi suất điều hành, tỷ giá trung tâm, quản lý ngoại hối và quy định kinh doanh vàng.",
      },
      {
        name: "Cục Thống kê (NSO/GSO)",
        url: "https://www.nso.gov.vn/",
        description: "Số liệu vĩ mô gốc hàng tháng/quý: GDP, CPI, lạm phát cơ bản, chỉ số giá vàng & USD, xuất nhập khẩu, IIP.",
      },
      {
        name: "Cổng TTĐT Chính phủ",
        url: "https://chinhphu.vn/thong-tin-bo-nganh?gmist=3658",
        description: "Nghị định, nghị quyết điều hành kinh tế – chính trị, giải ngân đầu tư công và chính sách ngành.",
      },
    ],
  },
  {
    id: "vn-analytics",
    title: "Dữ liệu phân tích & Báo chí tài chính Việt Nam",
    items: [
      {
        name: "VietstockFinance",
        url: "https://finance.vietstock.vn/",
        description: "Dữ liệu toàn diện cả 3 sàn (HOSE, HNX, UPCoM) và trái phiếu doanh nghiệp, mạnh về báo cáo tài chính, lịch sự kiện, giao dịch nội bộ, cổ đông lớn và xuất dữ liệu.",
      },
      {
        name: "FireAnt",
        url: "https://fireant.vn/",
        description: "Nền tảng dữ liệu thời gian thực, biểu đồ kỹ thuật, cảnh báo giá, theo dõi dòng tiền khối ngoại/tự doanh và cộng đồng nhà đầu tư trong nước.",
      },
      {
        name: "CafeF",
        url: "https://cafef.vn/",
        description: "Cập nhật nhanh tin tức chứng khoán, tài chính – ngân hàng, trái phiếu, bất động sản và diễn biến doanh nghiệp trong ngày.",
      },
      {
        name: "VnEconomy",
        url: "https://vneconomy.vn/trang-tai-chinh-cafef-co-them-phien-ban-di-dong.htm",
        description: "Cùng các báo chuyên ngành (Báo Đầu tư, Thời báo Tài chính Việt Nam, Tạp chí Thị trường Tài chính Tiền tệ): góc nhìn phân tích chính sách, đầu tư công và vĩ mô có chiều sâu.",
      },
    ],
  },
  {
    id: "global-gold-macro",
    title: "Dữ liệu Vàng & Kinh tế – Chính trị Quốc tế",
    items: [
      {
        name: "Kitco",
        url: "https://www.kitco.com/",
        description: "Theo dõi giá vàng giao ngay (XAU/USD), biểu đồ kim loại quý và tin tức ngành vàng toàn cầu.",
      },
      {
        name: "World Gold Council – Data",
        url: "https://www.gold.org/goldhub/data",
        description: "Tra cứu dòng tiền ETF vàng, dự trữ vàng của các ngân hàng trung ương và chênh lệch giá vàng nội địa – quốc tế.",
      },
      {
        name: "Web Giá – Giá vàng",
        url: "https://webgia.com/gia-vang/the-gioi/",
        description: "Đối chiếu nhanh giá vàng thế giới quy đổi, tỷ giá ngân hàng thương mại và lãi suất trong nước.",
      },
      {
        name: "FRED (St. Louis Fed)",
        url: "https://fred.stlouisfed.org/",
        description: "Kho dữ liệu vĩ mô Mỹ chuẩn mực (lãi suất Fed, lợi suất trái phiếu Kho bạc Mỹ, CPI, thất nghiệp, cung tiền) – yếu tố trực tiếp chi phối giá vàng và tỷ giá USD/VND.",
      },
      {
        name: "Lịch Kinh tế – Investing.com",
        url: "https://vn.investing.com/economic-calendar",
        description: "Theo dõi lịch công bố các sự kiện 3 sao (họp FOMC/Fed, Non-Farm Payrolls, CPI, GDP toàn cầu) kèm mức dự báo và thực tế.",
      },
      {
        name: "Tin tức kinh tế – địa chính trị quốc tế",
        url: "https://www.tradingview.com/",
        description: "Reuters, Bloomberg, Financial Times, The Economist và TradingView (theo dõi DXY, lợi suất trái phiếu Mỹ 10 năm, giá dầu Brent/WTI và biểu đồ liên thị trường).",
      },
    ],
  },
];

export interface TrainingSection {
  id: string;
  title: string;
  summary: string;
  links?: { label: string; url: string }[];
  bullets?: string[];
}

export const TRAINING_RESOURCES: TrainingSection[] = [
  {
    id: "damodaran",
    title: "Kho bài giảng & Ebook định giá miễn phí – GS. Aswath Damodaran (NYU Stern)",
    summary: "Trọn bộ slide, bài tập và mô hình định giá Excel miễn phí về định giá dòng tiền (DCF) và định giá tương đối.",
    links: [
      { label: "Valuation Lecture Notes", url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/eqlect.htm" },
      { label: "Valuation Online Class (25 bài giảng ngắn)", url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastvalonline.htm" },
    ],
  },
  {
    id: "fa-books",
    title: "Sách kinh điển về phân tích cơ bản & đầu tư giá trị",
    summary: "Nền tảng đọc báo cáo tài chính, đánh giá lợi thế cạnh tranh và lọc cổ phiếu tăng trưởng.",
    bullets: [
      "Nhà đầu tư thông minh — Benjamin Graham",
      "Trên đỉnh Phố Wall — Peter Lynch",
      "Cổ phiếu thường, lợi nhuận phi thường — Philip Fisher",
      "Làm giàu từ chứng khoán — William O'Neil (phương pháp CANSLIM rất hợp để lọc cổ phiếu tăng trưởng trên HOSE/HNX)",
    ],
  },
  {
    id: "ta-books",
    title: "Sách nền tảng về phân tích kỹ thuật & quản trị rủi ro",
    summary: "Kỷ luật điểm mua/bán, xu hướng, quản trị vị thế và kiểm soát tâm lý giao dịch.",
    bullets: [
      "Phân tích kỹ thuật thị trường tài chính — John J. Murphy",
      "Giao dịch như một phù thủy chứng khoán — Mark Minervini",
      "Tâm lý thị trường chứng khoán — Brett Steenbarger",
    ],
  },
  {
    id: "cfa-cmt",
    title: "Khung đào tạo chuẩn quốc tế",
    summary: "Hệ thống hóa năng lực phân tích tài chính, định giá và phân tích kỹ thuật theo chuẩn nghề nghiệp.",
    bullets: [
      "CFA Program: trọng tâm Financial Statement Analysis, Equity Valuation, Fixed Income và Portfolio Management.",
      "CMT (Chartered Market Technician): chuẩn hóa phân tích kỹ thuật và quản trị rủi ro hệ thống.",
    ],
  },
];
