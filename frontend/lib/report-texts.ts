/* What the combined report says about its own score.
 *
 * The score comes from the company's own answers. Nothing here may claim more than that: no compliance
 * with GRI, no place among other companies (the site does not compare them), nothing about what the
 * company publishes. Covered by tests/report-texts.test.mjs. */

type Text = { en: string; tr: string };

const LEVELS: { from: number; label: Text; narrative: Text }[] = [
  {
    from: 80,
    label: { en: 'Mature', tr: 'Olgun' },
    narrative: {
      en: 'According to your answers, most of the practices asked about are in place. Keep the evidence up to date, close the remaining gaps and consider independent assurance.',
      tr: 'Yanıtlarınıza göre, sorulan uygulamaların büyük bölümü yerinde. Kanıtları güncel tutun, kalan eksikleri kapatın ve bağımsız güvence almayı değerlendirin.',
    },
  },
  {
    from: 65,
    label: { en: 'Advanced', tr: 'Gelişmiş' },
    narrative: {
      en: 'According to your answers, strong systems are in place in many areas. Close the gaps in the lower-scoring categories first.',
      tr: 'Yanıtlarınıza göre birçok alanda güçlü sistemler var. Önce düşük puanlı kategorilerdeki eksikleri kapatın.',
    },
  },
  {
    from: 50,
    label: { en: 'Managed', tr: 'Yönetilen' },
    narrative: {
      en: 'According to your answers, the basic practices are in place, but consistency and depth need strengthening. Prioritise measurement systems and formal reporting processes.',
      tr: 'Yanıtlarınıza göre temel uygulamalar yerinde, ancak tutarlılık ve derinlik artırılmalı. Ölçüm ve raporlama sistemlerinin güçlendirilmesine öncelik verin.',
    },
  },
  {
    from: 35,
    label: { en: 'Developing', tr: 'Gelişiyor' },
    narrative: {
      en: 'According to your answers, the first steps have been taken, but there is no systematic approach yet. Formalise policies and set measurable targets next.',
      tr: 'Yanıtlarınıza göre ilk adımlar atılmış, ancak henüz sistematik bir yaklaşım yok. Sıradaki adım, politikaları resmileştirmek ve ölçülebilir hedefler belirlemek.',
    },
  },
  {
    from: 0,
    label: { en: 'Initial', tr: 'Başlangıç' },
    narrative: {
      en: 'According to your answers, most of the practices asked about are not in place yet. Immediate priorities: written baseline policies, named owners and data collection.',
      tr: 'Yanıtlarınıza göre, sorulan uygulamaların çoğu henüz yerleşmemiş. Acil öncelikler: temel politikaların yazılı hale getirilmesi, sorumluların atanması ve veri toplamanın başlatılması.',
    },
  },
];

const level = (score: number) => LEVELS.find((l) => score >= l.from) ?? LEVELS[LEVELS.length - 1];
const pick = (text: Text, lang: string) => (lang === 'tr' ? text.tr : text.en);

export const maturityLabel = (score: number, lang: string): string => pick(level(score).label, lang);
export const maturityNarrative = (score: number, lang: string): string => pick(level(score).narrative, lang);

/** What the score rests on, under the score itself. */
export function scoreBasis(done: number, total: number, lang: string): string {
  return lang === 'tr'
    ? `Bu skor, ${total} aşamadan tamamlanan ${done} aşamadaki kendi yanıtlarınıza dayanır${done < total ? '; kalan aşamalar tamamlandıkça değişebilir' : ''}. Bağımsız bir doğrulama değildir.`
    : `This score rests on your own answers in ${done} of ${total} phases${done < total ? ' and may change as you complete the others' : ''}. It is not an independent verification.`;
}

/** The note beside the disclosure index. GRI 1 lets an organisation publish a "statement of use" only after it
 *  has published its content index and notified GRI, so the report must not write one in its name. */
export function aboutReport(company: string, done: number, total: number, lang: string): string {
  return lang === 'tr'
    ? `Bu rapor, ${company ? `${company} tarafından ` : ''}GRI Standartları konularına ilişkin sorulara verilen yanıtlardan oluşturulmuştur; ${done}/${total} aşama tamamlanmıştır. Bir öz değerlendirmedir ve GRI 1'de tanımlanan kullanım beyanının yerini tutmaz.`
    : `This report was made from the answers ${company ? `of ${company} ` : ''}to questions on the topics of the GRI Standards; ${done}/${total} phases are complete. It is a self-assessment and does not replace the statement of use defined in GRI 1.`;
}
