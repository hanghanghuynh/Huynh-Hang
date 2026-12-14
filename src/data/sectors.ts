/** Bản đồ ngành đơn giản dùng cho cảnh báo trần 30%/ngành (chỉnh theo danh mục của bạn). */
export const SECTOR_MAP: Record<string, string> = {
  HPG: "Thép", HSG: "Thép", NKG: "Thép",
  SSI: "Chứng khoán", VND: "Chứng khoán", SHS: "Chứng khoán", HCM: "Chứng khoán", VCI: "Chứng khoán",
  PVS: "Dầu khí", BSR: "Dầu khí", GAS: "Dầu khí", PVD: "Dầu khí",
  FPT: "Công nghệ", VNM: "Tiêu dùng", MWG: "Bán lẻ", REE: "Cơ điện lạnh/Năng lượng", ACV: "Hạ tầng hàng không",
  VCB: "Ngân hàng", MBB: "Ngân hàng", TCB: "Ngân hàng", ACB: "Ngân hàng", CTG: "Ngân hàng", BID: "Ngân hàng",
  VHM: "Bất động sản", VIC: "Bất động sản", DIG: "Bất động sản", DGC: "Hoá chất",
};

export const sectorOf = (ticker: string): string => SECTOR_MAP[ticker.toUpperCase()] ?? "Khác";
