/* GRI content index of the combined report.
 *
 * Every core criterion with the GRI disclosure it covers, as listed in the GRI
 * master question bank.  `code` is the category key the API returns in
 * `category_scores`.  Names are the same as the questionnaire's categories;
 * tests/combined-report.test.mjs checks both against the fixture.
 */

export interface IndexRow { code: string; gri: string; en: string; tr: string }

/** Criteria per phase number (1 Governance, 2 Environment, 3 Social, 4 Economic). */
export const CORE_INDEX: Record<number, IndexRow[]> = {
  1: [
    { code: 'G1', gri: 'GRI 2-9', en: 'Board Oversight & Governance', tr: 'Yönetim Kurulu Gözetimi ve Yönetişim' },
    { code: 'G2', gri: 'GRI 2-13', en: 'Executive ESG Accountability', tr: 'Üst Yönetimin ESG Hesap Verebilirliği' },
    { code: 'G3', gri: 'GRI 2-19', en: 'Executive Remuneration & ESG', tr: 'Üst Yönetim Ücretlendirmesi ve ESG' },
    { code: 'G4', gri: 'GRI 3-1', en: 'Materiality Assessment', tr: 'Önemlilik Değerlendirmesi' },
    { code: 'G5', gri: 'GRI 2-22', en: 'Sustainability Strategy', tr: 'Sürdürülebilirlik Stratejisi' },
    { code: 'G6', gri: 'GRI 2-29', en: 'Stakeholder Engagement', tr: 'Paydaş Katılımı' },
    { code: 'G7', gri: 'GRI 2-30', en: 'Collective Bargaining', tr: 'Toplu Pazarlık' },
    { code: 'G8', gri: 'GRI 205', en: 'Anti-Corruption Programme', tr: 'Yolsuzlukla Mücadele Programı' },
    { code: 'G9', gri: 'GRI 2-25', en: 'Grievance Mechanisms', tr: 'Şikâyet Mekanizmaları' },
    { code: 'G10', gri: 'GRI 2-5', en: 'External Assurance', tr: 'Dış Güvence' },
    { code: 'G11', gri: 'GRI / CSRD / ISSB', en: 'Reporting Frameworks', tr: 'Raporlama Çerçeveleri' },
    { code: 'G12', gri: 'GRI 2-6', en: 'Supplier Code of Conduct', tr: 'Tedarikçi Davranış Kuralları' },
    { code: 'G13', gri: 'GRI 207', en: 'Tax Transparency', tr: 'Vergi Şeffaflığı' },
    { code: 'G14', gri: 'GRI 201-1', en: 'Economic Value Distribution', tr: 'Ekonomik Değer Dağılımı' },
    { code: 'G15', gri: 'GRI 2-28', en: 'Responsible Lobbying & Political Engagement', tr: 'Sorumlu Lobicilik ve Siyasi Katılım' },
    { code: 'G16', gri: 'GRI 206-1', en: 'Anti-Competitive Practices & Market Conduct', tr: 'Rekabete Aykırı Uygulamalar ve Piyasa Davranışı' },
  ],
  2: [
    { code: 'E1', gri: 'GRI 305-1/2', en: 'GHG Scope 1 & 2 Emissions', tr: 'Sera Gazı Emisyonları: Kapsam 1 ve 2' },
    { code: 'E2', gri: 'GRI 305-3', en: 'GHG Scope 3 Emissions', tr: 'Sera Gazı Emisyonları: Kapsam 3' },
    { code: 'E3', gri: 'GRI 305 / SBTi', en: 'Science-Based Climate Targets', tr: 'Bilim Temelli İklim Hedefleri' },
    { code: 'E4', gri: 'GRI 201-2 / TCFD', en: 'Climate Financial Risk — TCFD', tr: 'İklimle İlgili Finansal Risk — TCFD' },
    { code: 'E5', gri: 'GRI 305', en: 'Internal Carbon Pricing', tr: 'İçsel Karbon Fiyatlandırması' },
    { code: 'E6', gri: 'GRI 302-1/3/4', en: 'Energy Management', tr: 'Enerji Yönetimi' },
    { code: 'E7', gri: 'GRI 303-1/2/4', en: 'Water Management', tr: 'Su Yönetimi' },
    { code: 'E8', gri: 'GRI 306-1/2/3', en: 'Waste & Circular Economy', tr: 'Atık ve Döngüsel Ekonomi' },
    { code: 'E9', gri: 'GRI 304-1/3', en: 'Biodiversity & Ecosystems', tr: 'Biyoçeşitlilik ve Ekosistemler' },
    { code: 'E10', gri: 'GRI 305-7', en: 'Air Quality & Pollutants', tr: 'Hava Kalitesi ve Kirleticiler' },
    { code: 'E11', gri: 'GRI 308-1/2', en: 'Supplier Environmental Standards', tr: 'Tedarikçi Çevre Standartları' },
    { code: 'E12', gri: 'GRI 304 / TNFD', en: 'Deforestation & Land Use', tr: 'Ormansızlaşma ve Arazi Kullanımı' },
    { code: 'E13', gri: 'GRI 201-2 / TCFD Pillar 2', en: 'Climate Operational Adaptation', tr: 'Operasyonların İklime Uyumu' },
    { code: 'E14', gri: 'GRI 304 / TNFD / SBTN', en: 'Biodiversity & Nature — TNFD Aligned', tr: 'Biyoçeşitlilik ve Doğa — TNFD Uyumlu' },
  ],
  3: [
    { code: 'S1', gri: 'GRI 403-1', en: 'OHS Management System', tr: 'İSG Yönetim Sistemi' },
    { code: 'S2', gri: 'GRI 403-5', en: 'OHS Training & Safety Culture', tr: 'İSG Eğitimi ve Güvenlik Kültürü' },
    { code: 'S3', gri: 'GRI 403-6', en: 'Psychosocial Health & Mental Wellbeing', tr: 'Psikososyal Sağlık ve Ruh Sağlığı' },
    { code: 'S4', gri: 'GRI 401-1', en: 'Employee Turnover & Retention', tr: 'Çalışan Devir Hızı ve Elde Tutma' },
    { code: 'S5', gri: 'GRI 202-1 / 405-2', en: 'Living Wage & Pay Equity', tr: 'Yaşam Ücreti ve Ücret Eşitliği' },
    { code: 'S6', gri: 'GRI 202-1 / 2-19', en: 'CEO-to-Worker Pay Ratio Transparency', tr: 'CEO / Çalışan Ücret Oranı Şeffaflığı' },
    { code: 'S7', gri: 'GRI 401-3', en: 'Parental & Family Leave', tr: 'Ebeveyn ve Aile İzni' },
    { code: 'S8', gri: 'GRI 402', en: 'Operational Change Notification', tr: 'Operasyonel Değişiklik Bildirimi' },
    { code: 'S9', gri: 'GRI 404-1/2/3', en: 'Training & Development', tr: 'Eğitim ve Gelişim' },
    { code: 'S10', gri: 'GRI 405-1', en: 'Board & Leadership Diversity', tr: 'Yönetim Kurulu ve Liderlik Çeşitliliği' },
    { code: 'S11', gri: 'GRI 405/406', en: 'Workforce DEI Programme', tr: 'Çeşitlilik, Eşitlik ve Kapsayıcılık (DEI) Programı' },
    { code: 'S12', gri: 'GRI 405-1', en: 'Disability Inclusion & Employment', tr: 'Engelli Bireylerin Kapsayıcılığı ve İstihdamı' },
    { code: 'S13', gri: 'GRI 2-23/24 / UNGP', en: 'Human Rights Due Diligence', tr: 'İnsan Hakları Durum Tespiti' },
    { code: 'S14', gri: 'GRI 408/409', en: 'Child & Forced Labour Prevention', tr: 'Çocuk İşçiliği ve Zorla Çalıştırmanın Önlenmesi' },
    { code: 'S15', gri: 'GRI 409 / ILO', en: 'Migrant & Seasonal Worker Rights', tr: 'Göçmen ve Mevsimlik İşçi Hakları' },
    { code: 'S16', gri: 'GRI 407 / ILO 87/98', en: 'Freedom of Association & Collective Bargaining', tr: 'Örgütlenme Özgürlüğü ve Toplu Pazarlık' },
    { code: 'S17', gri: 'GRI 411 / UNGP / IFC PS7', en: 'Indigenous Peoples\' Rights', tr: 'Yerli Halkların Hakları' },
    { code: 'S18', gri: 'GRI 414-2 / 408', en: 'Tier 2 Supply Chain Social Standards', tr: 'Tier 2 Tedarik Zincirinde Sosyal Standartlar' },
    { code: 'S19', gri: 'GRI 202-1 / 414', en: 'Living Wage in Supply Chain', tr: 'Tedarik Zincirinde Yaşam Ücreti' },
    { code: 'S20', gri: 'GRI 414 / ETI / ACT', en: 'Supplier Wage Audit Programme', tr: 'Tedarikçi Ücret Denetimi Programı' },
    { code: 'S21', gri: 'GRI 413-1/2', en: 'Community Impact & Social Investment', tr: 'Toplumsal Etki ve Sosyal Yatırım' },
    { code: 'S22', gri: 'GRI 418-1', en: 'Customer Privacy & Data Security', tr: 'Müşteri Gizliliği ve Veri Güvenliği' },
    { code: 'S23', gri: 'GRI 417-1/3', en: 'Customer Health & Responsible Marketing', tr: 'Müşteri Sağlığı ve Sorumlu Pazarlama' },
    { code: 'S24', gri: 'GRI 416-1', en: 'Product Safety & Quality', tr: 'Ürün Güvenliği ve Kalitesi' },
  ],
  4: [
    { code: 'EC1', gri: 'GRI 201-2 / TCFD / IFRS S2', en: 'Climate Financial Risk — TCFD / IFRS S2', tr: 'İklimle İlgili Finansal Risk — TCFD / IFRS S2' },
    { code: 'EC2', gri: 'GRI 205-2/3', en: 'Anti-Corruption Measurement & Enforcement', tr: 'Yolsuzlukla Mücadelede Ölçüm ve Yaptırım' },
    { code: 'EC3', gri: 'GRI 201-1', en: 'Economic Value Generated & Distributed', tr: 'Üretilen ve Dağıtılan Ekonomik Değer' },
    { code: 'EC4', gri: 'GRI 207-1/2/3/4', en: 'Tax Transparency', tr: 'Vergi Şeffaflığı' },
    { code: 'EC5', gri: 'GRI 202-2 / 204-1', en: 'Local Procurement & Employment', tr: 'Yerel Satın Alma ve İstihdam' },
    { code: 'EC6', gri: 'GRI 203-1/2', en: 'Social Value & Infrastructure Investment', tr: 'Sosyal Değer ve Altyapı Yatırımı' },
    { code: 'EC7', gri: 'GRI 203 / EU Taxonomy / ISSB S2', en: 'Sustainable Finance & Green Capital Allocation', tr: 'Sürdürülebilir Finans ve Yeşil Sermaye Tahsisi' },
    { code: 'EC8', gri: 'GRI 201 / ISSB S1 / TCFD', en: 'ESG in Capital Allocation & Investment Decisions', tr: 'Sermaye Tahsisi ve Yatırım Kararlarında ESG' },
    { code: 'EC9', gri: 'GRI 201-3/4 / GRI 203', en: 'R&D Sustainability Investment & Government Subsidies', tr: 'Sürdürülebilirlik Ar-Ge Yatırımı ve Devlet Destekleri' },
  ],
};

/** Standards behind each sector module, by the category key of the module. */
export const SECTOR_STANDARDS: Record<string, string> = {
  'GRI Sector: Agriculture & Food': 'GRI 13',
  'GRI Sector: Energy & Utilities': 'GRI 11',
  'GRI Sector: Financial Services': 'PCAF / TCFD',
  'GRI Sector: Manufacturing & Industry': 'GRI 300',
  'GRI Sector: Construction & Real Estate': 'GRESB',
  'GRI Sector: Healthcare & Pharma': 'IFPMA',
  'GRI Sector: Technology & IT': 'GRI 418',
  'GRI Sector: Retail & Trade': 'GRI 300 / 400',
};
