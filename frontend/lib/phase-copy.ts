/** Titles and descriptions of the five GRI phases (order and survey-name keys come from PHASES). */
export const PHASE_COPY: Record<number, { labelEn: string; labelTr: string; descEn: string; descTr: string }> = {
  1: { labelEn: 'Governance & Strategy',     labelTr: 'Yönetişim ve Strateji',
       descEn: 'Corporate governance, ethics, board oversight and strategic sustainability commitments (G1–G16)',
       descTr: 'Kurumsal yönetişim, etik, yönetim kurulu gözetimi ve stratejik sürdürülebilirlik taahhütleri (G1–G16)' },
  2: { labelEn: 'Environmental Performance', labelTr: 'Çevre Performansı',
       descEn: 'Climate, energy, water, biodiversity and circular economy (E1–E14)',
       descTr: 'İklim, enerji, su, biyoçeşitlilik ve döngüsel ekonomi (E1–E14)' },
  3: { labelEn: 'Social Performance',        labelTr: 'Sosyal Performans',
       descEn: 'Workforce, health & safety, community, human rights and diversity (S1–S24)',
       descTr: 'İşgücü, iş sağlığı güvenliği, toplum, insan hakları ve çeşitlilik (S1–S24)' },
  4: { labelEn: 'Economic Performance',      labelTr: 'Ekonomik Performans',
       descEn: 'Economic value, procurement, tax transparency and anti-corruption (EC1–EC9)',
       descTr: 'Ekonomik değer, tedarik, vergi şeffaflığı ve yolsuzlukla mücadele (EC1–EC9)' },
  5: { labelEn: 'Sector Standard',           labelTr: 'Sektör Standardı',
       descEn: 'Industry-specific sustainability topics for the sector you choose',
       descTr: 'Seçtiğiniz sektöre özgü sürdürülebilirlik konuları' },
};

export const phaseTitle = (num: number, lang: string) => (lang === 'tr' ? PHASE_COPY[num].labelTr : PHASE_COPY[num].labelEn);
