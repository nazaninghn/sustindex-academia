"""
GRI-specific recommendation engine.

Maps (category_type, score_band) → list of actionable recommendations.
Each recommendation includes title, description, GRI standard reference,
effort level, and a quick-win action, with the texts in English and Turkish
(`*_tr`).

Called from QuestionnaireAttempt.get_recommendations().
"""

import logging as _logging
import re as _re
_log = _logging.getLogger(__name__)

# ── Category type detection ────────────────────────────────────────────────

# The core criteria are categories named by their code: G1-G16, E1-E14, S1-S24, EC1-EC9.
_CRITERION_RE = _re.compile(r'(EC|G|E|S)\d+')
_CRITERION_TYPES = {'G': 'governance', 'E': 'environmental', 'S': 'social', 'EC': 'governance'}


def _cat_type(name: str) -> str:
    criterion = _CRITERION_RE.fullmatch(name.strip())
    if criterion:
        return _CRITERION_TYPES[criterion.group(1)]
    n = name.lower()
    if any(x in n for x in ('govern', 'strateg', 'yönet', 'strateji', 'economic', 'ekonomi', 'reporting', 'raporl')):
        return 'governance'
    if any(x in n for x in ('environ', 'çevre', 'energy', 'enerji', 'emission', 'waste', 'climate')):
        return 'environmental'
    if any(x in n for x in ('social', 'sosyal', 'labour', 'health', 'safety', 'community', 'worker')):
        return 'social'
    if any(x in n for x in ('agriculture', 'food', 'tarım', 'gıda')):
        return 'sector_agri'
    if any(x in n for x in ('financial', 'finans', 'banking', 'investment')):
        return 'sector_finance'
    if any(x in n for x in ('construction', 'real estate', 'inşaat', 'gayrimenkul')):
        return 'sector_construction'
    if any(x in n for x in ('manufacturing', 'industry', 'imalat', 'sanayi')):
        return 'sector_manufacturing'
    if any(x in n for x in ('healthcare', 'pharma', 'sağlık', 'ilaç')):
        return 'sector_health'
    if any(x in n for x in ('technology', 'teknoloji', 'software', 'it')):
        return 'sector_tech'
    if any(x in n for x in ('retail', 'trade', 'perakende', 'ticaret')):
        return 'sector_retail'
    return 'general'


def applies_to(category: dict, survey_id) -> bool:
    """Whether this GRI/ESG library has something to say about a category.

    It does for every survey the project ships.  A survey made in the admin can
    be about anything ("TISAX" with "Infrastructure", "Training & Awareness"),
    so there a category counts only when it is one of the GRI criteria (a copy
    of a phase) or has E/S/G weights.
    """
    from .phases import is_custom_survey
    if not is_custom_survey(survey_id):
        return True
    name = (category.get('name') or '').strip()
    return bool(
        _CRITERION_RE.fullmatch(name) or name.startswith('GRI ')
        or any(category.get(f'{pillar}_weight') for pillar in ('environmental', 'social', 'governance'))
    )


# ── Score band helper ──────────────────────────────────────────────────────

def _band(pct: float) -> str:
    if pct >= 80: return 'excellent'
    if pct >= 60: return 'good'
    if pct >= 40: return 'developing'
    if pct >= 20: return 'initial'
    return 'critical'


# ── Maturity label ─────────────────────────────────────────────────────────

def maturity_label(pct: float, lang: str = 'en') -> str:
    band = _band(pct)
    labels = {
        'en': {
            'excellent':  'Mature',
            'good':       'Established',
            'developing': 'Developing',
            'initial':    'Initial',
            'critical':   'Critical',
        },
        'tr': {
            'excellent':  'Olgun',
            'good':       'Yerleşik',
            'developing': 'Gelişmekte',
            'initial':    'Başlangıç',
            'critical':   'Kritik',
        },
    }
    return labels.get(lang, labels['en'])[band]


# ── Recommendation library ─────────────────────────────────────────────────

_RECS = {

    'governance': {
        'critical': [
            {
                'title': 'Establish Board-Level Sustainability Governance',
                'description': 'No formal sustainability oversight exists at board level. Appoint a dedicated sustainability committee or assign a C-suite ESG sponsor with clear mandate and reporting lines.',
                'gri_standard': 'GRI 2-9 · GRI 2-12',
                'timeline_days': 90,
                'effort': 'High',
                'quick_win': 'Draft a one-page board sustainability mandate within 30 days and present to the audit committee.',
                'title_tr': 'Yönetim Kurulu Düzeyinde Sürdürülebilirlik Yönetişimi Kurun',
                'description_tr': 'Yönetim kurulu düzeyinde resmi bir sürdürülebilirlik gözetimi bulunmuyor. Görev tanımı ve raporlama hatları net olan bir sürdürülebilirlik komitesi kurun veya üst yönetimden bir ESG sponsoru atayın.',
                'quick_win_tr': '30 gün içinde yönetim kurulu için bir sayfalık sürdürülebilirlik görev tanımı hazırlayıp denetim komitesine sunun.',
            },
            {
                'title': 'Define Materiality & Stakeholder Engagement Process',
                'description': 'A formal double-materiality assessment is missing. Without this, ESG reporting lacks credibility and strategic direction.',
                'gri_standard': 'GRI 3-1 · GRI 2-29',
                'timeline_days': 120,
                'effort': 'Medium',
                'quick_win': 'Map top 10 stakeholder groups and schedule consultation sessions within 45 days.',
                'title_tr': 'Önemlilik ve Paydaş Katılımı Sürecini Tanımlayın',
                'description_tr': 'Resmi bir çift önemlilik değerlendirmesi yapılmamış. Bu değerlendirme olmadan ESG raporlaması güvenilirlikten ve stratejik yönden yoksun kalır.',
                'quick_win_tr': 'En önemli 10 paydaş grubunu haritalandırın ve 45 gün içinde görüşme oturumları planlayın.',
            },
        ],
        'initial': [
            {
                'title': 'Formalise ESG Strategy with Measurable KPIs',
                'description': 'Sustainability commitments exist informally but lack documented targets and ownership. Develop a 3-year ESG roadmap with SMART targets aligned to GRI Universal Standards.',
                'gri_standard': 'GRI 2-22 · GRI 3-3',
                'timeline_days': 90,
                'effort': 'Medium',
                'quick_win': 'Set 3 headline ESG KPIs this quarter; assign an owner to each.',
                'title_tr': "ESG Stratejisini Ölçülebilir KPI'larla Resmileştirin",
                'description_tr': 'Sürdürülebilirlik taahhütleri gayriresmi olarak var, ancak yazılı hedefleri ve sorumluları yok. GRI Evrensel Standartları ile uyumlu SMART hedefler içeren 3 yıllık bir ESG yol haritası geliştirin.',
                'quick_win_tr': "Bu çeyrekte 3 ana ESG KPI'ı belirleyin ve her birine bir sorumlu atayın.",
            },
            {
                'title': 'Implement Anti-Corruption & Ethics Framework',
                'description': 'Low scores on anti-bribery and tax transparency. Adopt a formal code of conduct, third-party due-diligence procedure, and whistleblower channel.',
                'gri_standard': 'GRI 205-1 · GRI 206-1 · GRI 207-1',
                'timeline_days': 60,
                'effort': 'Medium',
                'quick_win': 'Publish a code of conduct on the company website within 30 days.',
                'title_tr': 'Yolsuzlukla Mücadele ve Etik Çerçevesini Uygulayın',
                'description_tr': 'Rüşvetle mücadele ve vergi şeffaflığı puanları düşük. Resmi bir davranış kuralları belgesi, üçüncü taraf durum tespiti prosedürü ve ihbar kanalı oluşturun.',
                'quick_win_tr': 'Davranış kurallarını 30 gün içinde şirketin web sitesinde yayımlayın.',
            },
        ],
        'developing': [
            {
                'title': 'Strengthen Sustainability Reporting Alignment (CSRD / TCFD)',
                'description': 'Governance disclosures are partially complete. Align reporting to CSRD double-materiality requirements and TCFD climate risk framework.',
                'gri_standard': 'GRI 2-14 · GRI 201-2',
                'timeline_days': 180,
                'effort': 'High',
                'quick_win': 'Commission a CSRD gap analysis from an external auditor in 60 days.',
                'title_tr': 'Sürdürülebilirlik Raporlamasının Uyumunu Güçlendirin (CSRD / TCFD)',
                'description_tr': "Yönetişim açıklamaları kısmen tamamlanmış. Raporlamayı CSRD'nin çift önemlilik gereklilikleri ve TCFD iklim riski çerçevesiyle uyumlu hale getirin.",
                'quick_win_tr': '60 gün içinde bir dış denetçiye CSRD boşluk analizi yaptırın.',
            },
            {
                'title': 'Integrate ESG into Executive Compensation',
                'description': 'Link a portion of senior leadership variable pay to verified ESG performance targets to strengthen accountability.',
                'gri_standard': 'GRI 2-19 · GRI 2-20',
                'timeline_days': 120,
                'effort': 'Medium',
                'quick_win': 'Include an ESG metric in the next annual performance review cycle.',
                'title_tr': "ESG'yi Üst Yönetim Ücretlendirmesine Dahil Edin",
                'description_tr': 'Hesap verebilirliği güçlendirmek için üst yönetimin değişken ücretinin bir bölümünü doğrulanmış ESG performans hedeflerine bağlayın.',
                'quick_win_tr': 'Bir sonraki yıllık performans değerlendirme döngüsüne bir ESG ölçütü ekleyin.',
            },
        ],
        'good': [
            {
                'title': 'Pursue Third-Party Assurance for ESG Disclosures',
                'description': 'Strong governance foundations are in place. Obtain limited or reasonable assurance on key ESG metrics from an accredited assurance provider to boost investor confidence.',
                'gri_standard': 'GRI 2-5',
                'timeline_days': 180,
                'effort': 'High',
                'quick_win': 'Issue an RFP for ESG assurance services this quarter.',
                'title_tr': 'ESG Açıklamaları İçin Üçüncü Taraf Güvencesi Alın',
                'description_tr': 'Güçlü yönetişim temelleri mevcut. Yatırımcı güvenini artırmak için temel ESG metriklerinde akredite bir güvence sağlayıcısından sınırlı veya makul güvence alın.',
                'quick_win_tr': 'Bu çeyrekte ESG güvence hizmetleri için teklif çağrısı (RFP) yayımlayın.',
            },
        ],
        'excellent': [
            {
                'title': 'Embed Integrated Thinking (IR Framework)',
                'description': 'Your answers show mature governance practice. Consider publishing an Integrated Report aligned to IIRC/VRF principles, linking financial and non-financial value creation.',
                'gri_standard': 'GRI 2-22 · IIRC Framework',
                'timeline_days': 365,
                'effort': 'High',
                'quick_win': 'Map your existing disclosures to the six capitals of the Integrated Reporting Framework.',
                'title_tr': 'Entegre Düşünceyi Kurumsallaştırın (Entegre Raporlama Çerçevesi)',
                'description_tr': 'Yanıtlarınız olgun yönetişim uygulamaları gösteriyor. Finansal ve finansal olmayan değer yaratımını birbirine bağlayan, IIRC/VRF ilkeleriyle uyumlu bir Entegre Rapor yayımlamayı değerlendirin.',
                'quick_win_tr': "Mevcut açıklamalarınızı Entegre Raporlama Çerçevesi'ndeki altı sermaye öğesiyle eşleştirin.",
            },
        ],
    },

    'environmental': {
        'critical': [
            {
                'title': 'Establish GHG Inventory (Scope 1 & 2)',
                'description': 'No greenhouse gas baseline exists. Without measurement you cannot manage climate risk or meet emerging regulatory requirements. Start with a Scope 1 & 2 inventory using the GHG Protocol.',
                'gri_standard': 'GRI 305-1 · GRI 305-2',
                'timeline_days': 90,
                'effort': 'Medium',
                'quick_win': 'Collect 12 months of utility bills and fuel purchase data; engage an energy auditor.',
                'title_tr': 'Sera Gazı Envanteri Oluşturun (Kapsam 1 ve 2)',
                'description_tr': "Sera gazı emisyonları için bir başlangıç değeri bulunmuyor. Ölçüm olmadan iklim riskini yönetemez ve yeni düzenleyici gereklilikleri karşılayamazsınız. GHG Protocol'ü kullanarak Kapsam 1 ve 2 envanteriyle başlayın.",
                'quick_win_tr': 'Son 12 ayın elektrik, doğal gaz ve benzeri faturaları ile yakıt alım verilerini toplayın; bir enerji etüdü uzmanıyla çalışın.',
            },
            {
                'title': 'Develop Energy Management Plan',
                'description': 'Energy data is not tracked. Conduct an ISO 50001-aligned energy audit to identify the top 5 consumption sources and set a reduction target.',
                'gri_standard': 'GRI 302-1 · GRI 302-4',
                'timeline_days': 90,
                'effort': 'Medium',
                'quick_win': 'Install sub-metering on the 3 highest energy-use assets within 60 days.',
                'title_tr': 'Enerji Yönetim Planı Geliştirin',
                'description_tr': 'Enerji verileri izlenmiyor. En büyük 5 tüketim kaynağını belirlemek için ISO 50001 ile uyumlu bir enerji etüdü yapın ve bir azaltım hedefi belirleyin.',
                'quick_win_tr': '60 gün içinde en çok enerji tüketen 3 varlığa alt sayaç takın.',
            },
        ],
        'initial': [
            {
                'title': 'Extend GHG Inventory to Scope 3',
                'description': 'Scope 1 & 2 are partially tracked. Map material Scope 3 categories (especially purchased goods, business travel, and waste) to understand the full climate footprint.',
                'gri_standard': 'GRI 305-3',
                'timeline_days': 120,
                'effort': 'High',
                'quick_win': 'Complete a Scope 3 screening assessment using the GHG Protocol Scope 3 Evaluator tool.',
                'title_tr': "Sera Gazı Envanterini Kapsam 3'e Genişletin",
                'description_tr': 'Kapsam 1 ve 2 kısmen izleniyor. İklim ayak izinin tamamını görmek için önemli Kapsam 3 kategorilerini (özellikle satın alınan mallar, iş seyahatleri ve atık) haritalandırın.',
                'quick_win_tr': 'GHG Protocol Scope 3 Evaluator aracıyla bir Kapsam 3 ön değerlendirmesi yapın.',
            },
            {
                'title': 'Implement Water & Waste Tracking',
                'description': 'Water consumption and waste diversion rates are not systematically measured. Set up metering and monthly reporting.',
                'gri_standard': 'GRI 303-1 · GRI 306-3',
                'timeline_days': 60,
                'effort': 'Low',
                'quick_win': 'Audit current waste disposal contracts to determine landfill vs recycling split.',
                'title_tr': 'Su ve Atık Takibini Uygulamaya Alın',
                'description_tr': 'Su tüketimi ve atıkların geri kazanıma yönlendirilme oranları sistematik olarak ölçülmüyor. Sayaçla ölçüm ve aylık raporlama kurun.',
                'quick_win_tr': 'Mevcut atık bertaraf sözleşmelerini inceleyerek düzenli depolama ve geri dönüşüm paylarını belirleyin.',
            },
        ],
        'developing': [
            {
                'title': 'Set Science-Based Targets (SBTi)',
                'description': 'Environmental performance is tracked but targets lack scientific alignment. Submit an SBTi commitment letter and develop a 1.5°C-aligned decarbonisation pathway.',
                'gri_standard': 'GRI 305-5 · TCFD Strategy b',
                'timeline_days': 180,
                'effort': 'High',
                'quick_win': 'Register on the SBTi website and assign an internal climate lead.',
                'title_tr': 'Bilim Temelli Hedefler Belirleyin (SBTi)',
                'description_tr': 'Çevresel performans izleniyor, ancak hedefler bilimsel temele dayanmıyor. SBTi taahhüt mektubunu sunun ve 1,5°C ile uyumlu bir karbonsuzlaşma yol haritası geliştirin.',
                'quick_win_tr': 'SBTi web sitesinde kayıt oluşturun ve kurum içinde bir iklim sorumlusu atayın.',
            },
            {
                'title': 'Assess Biodiversity & Nature Impact',
                'description': 'Climate metrics are developing but nature-related risks (TNFD) are unaddressed. Conduct a biodiversity impact screen for key operational sites.',
                'gri_standard': 'GRI 304-1 · TNFD',
                'timeline_days': 180,
                'effort': 'Medium',
                'quick_win': 'Use the ENCORE tool to screen operational sites for nature dependency.',
                'title_tr': 'Biyoçeşitlilik ve Doğa Etkisini Değerlendirin',
                'description_tr': 'İklim metrikleri gelişiyor, ancak doğayla ilgili riskler (TNFD) ele alınmıyor. Başlıca faaliyet sahaları için bir biyoçeşitlilik etki taraması yapın.',
                'quick_win_tr': 'Faaliyet sahalarının doğaya bağımlılığını ENCORE aracıyla tarayın.',
            },
        ],
        'good': [
            {
                'title': 'Develop a Circular Economy Roadmap',
                'description': 'Strong environmental metrics are in place. Advance to circular economy principles — design-for-disassembly, extended producer responsibility, and closed-loop material flows.',
                'gri_standard': 'GRI 301-2 · GRI 306-2',
                'timeline_days': 270,
                'effort': 'High',
                'quick_win': 'Map top 3 material streams and assess circularity opportunities.',
                'title_tr': 'Döngüsel Ekonomi Yol Haritası Geliştirin',
                'description_tr': 'Güçlü çevresel metrikler mevcut. Döngüsel ekonomi ilkelerine geçin: sökülebilir tasarım, genişletilmiş üretici sorumluluğu ve kapalı döngü malzeme akışları.',
                'quick_win_tr': 'En büyük 3 malzeme akışını haritalandırın ve döngüsellik fırsatlarını değerlendirin.',
            },
        ],
        'excellent': [
            {
                'title': 'Achieve Net-Zero & Nature-Positive Commitments',
                'description': 'Your answers show mature environmental practice. Formalise a net-zero commitment with interim milestones and disclose against TCFD + TNFD for comprehensive climate & nature transparency.',
                'gri_standard': 'GRI 305-5 · TCFD · TNFD',
                'timeline_days': 365,
                'effort': 'High',
                'quick_win': 'Publish your net-zero roadmap with verified milestones.',
                'title_tr': 'Net Sıfır ve Doğa Pozitif Taahhütlerini Hayata Geçirin',
                'description_tr': "Yanıtlarınız olgun çevre uygulamaları gösteriyor. Ara hedefler içeren bir net sıfır taahhüdünü resmileştirin; iklim ve doğa konusunda kapsamlı şeffaflık için TCFD ve TNFD'ye göre açıklama yapın.",
                'quick_win_tr': 'Doğrulanmış kilometre taşları içeren net sıfır yol haritanızı yayımlayın.',
            },
        ],
    },

    'social': {
        'critical': [
            {
                'title': 'Implement Occupational Health & Safety Management System',
                'description': 'OHS data is absent or incomplete. Implement an ISO 45001-aligned safety management system and begin tracking LTIFR and near-miss incidents.',
                'gri_standard': 'GRI 403-1 · GRI 403-9',
                'timeline_days': 90,
                'effort': 'High',
                'quick_win': 'Conduct a baseline H&S risk assessment across all operational sites within 45 days.',
                'title_tr': 'İş Sağlığı ve Güvenliği Yönetim Sistemi Kurun',
                'description_tr': 'İSG verileri yok veya eksik. ISO 45001 ile uyumlu bir güvenlik yönetim sistemi kurun; kayıp zamanlı kaza sıklık oranını (LTIFR) ve ramak kala olayları izlemeye başlayın.',
                'quick_win_tr': '45 gün içinde tüm faaliyet sahalarında bir başlangıç İSG risk değerlendirmesi yapın.',
            },
            {
                'title': 'Establish Human Rights Due Diligence Process',
                'description': 'No formal human rights risk assessment exists. Adopt a UNGP-aligned human rights due diligence process covering own operations and first-tier suppliers.',
                'gri_standard': 'GRI 409-1 · GRI 414-1',
                'timeline_days': 120,
                'effort': 'Medium',
                'quick_win': 'Map tier-1 suppliers by country and flag high human rights risk jurisdictions.',
                'title_tr': 'İnsan Hakları Durum Tespiti Süreci Oluşturun',
                'description_tr': 'Resmi bir insan hakları risk değerlendirmesi yok. Kendi faaliyetlerinizi ve Tier 1 tedarikçileri kapsayan, UNGP ile uyumlu bir insan hakları durum tespiti süreci benimseyin.',
                'quick_win_tr': 'Tier 1 tedarikçileri ülkelere göre haritalandırın ve insan hakları riski yüksek ülkeleri işaretleyin.',
            },
        ],
        'initial': [
            {
                'title': 'Publish Living Wage Commitment',
                'description': 'Compensation policies do not reference living wage benchmarks. Conduct a pay equity analysis and commit to closing gender pay gaps within a defined timeline.',
                'gri_standard': 'GRI 401-2 · GRI 405-2',
                'timeline_days': 90,
                'effort': 'Medium',
                'quick_win': 'Commission a gender pay gap analysis and publish the findings.',
                'title_tr': 'Yaşam Ücreti Taahhüdü Yayımlayın',
                'description_tr': 'Ücret politikaları yaşam ücreti ölçütlerini dikkate almıyor. Bir ücret eşitliği analizi yapın ve cinsiyete dayalı ücret farkını belirli bir takvim içinde kapatmayı taahhüt edin.',
                'quick_win_tr': 'Cinsiyete dayalı ücret farkı analizi yaptırın ve bulguları yayımlayın.',
            },
            {
                'title': 'Formalise Employee Training & Development Programmes',
                'description': 'Training hours and career development metrics are not tracked. Set minimum annual training hours per employee and link to succession planning.',
                'gri_standard': 'GRI 404-1 · GRI 404-2',
                'timeline_days': 90,
                'effort': 'Low',
                'quick_win': 'Introduce a learning management system (LMS) and track completion rates.',
                'title_tr': 'Çalışan Eğitim ve Gelişim Programlarını Resmileştirin',
                'description_tr': 'Eğitim saatleri ve kariyer gelişimi metrikleri izlenmiyor. Çalışan başına asgari yıllık eğitim saati belirleyin ve bunu yedekleme planlamasıyla ilişkilendirin.',
                'quick_win_tr': 'Bir öğrenme yönetim sistemi (LMS) devreye alın ve tamamlama oranlarını izleyin.',
            },
        ],
        'developing': [
            {
                'title': 'Advance Supply Chain Social Audit Programme',
                'description': 'Own-operations social performance is developing. Extend the due diligence programme to tier-2 suppliers using a recognised audit standard (SMETA, SA8000, or BSCI).',
                'gri_standard': 'GRI 414-2 · GRI 408-1',
                'timeline_days': 180,
                'effort': 'High',
                'quick_win': 'Require all tier-1 suppliers to complete a self-assessment questionnaire this year.',
                'title_tr': 'Tedarik Zinciri Sosyal Denetim Programını Geliştirin',
                'description_tr': 'Kendi faaliyetlerinizdeki sosyal performans gelişiyor. Tanınmış bir denetim standardı (SMETA, SA8000 veya BSCI) kullanarak durum tespiti programını Tier 2 tedarikçilere genişletin.',
                'quick_win_tr': 'Bu yıl tüm Tier 1 tedarikçilerin bir öz değerlendirme anketi doldurmasını zorunlu kılın.',
            },
            {
                'title': 'Strengthen Community Investment Strategy',
                'description': 'Local community engagement is ad hoc. Define a structured community investment strategy with a dedicated budget, outcome KPIs, and grievance mechanism.',
                'gri_standard': 'GRI 413-1 · GRI 413-2',
                'timeline_days': 120,
                'effort': 'Medium',
                'quick_win': 'Map the 5 most material community stakeholder groups within 30 days.',
                'title_tr': 'Toplumsal Yatırım Stratejisini Güçlendirin',
                'description_tr': "Yerel topluluklarla etkileşim plansız yürüyor. Ayrılmış bütçesi, sonuç KPI'ları ve şikâyet mekanizması olan yapılandırılmış bir toplumsal yatırım stratejisi tanımlayın.",
                'quick_win_tr': '30 gün içinde topluluktaki en önemli 5 paydaş grubunu haritalandırın.',
            },
        ],
        'good': [
            {
                'title': 'Set Diversity, Equity & Inclusion Targets',
                'description': 'Social performance is strong. Formalise DEI targets at board and senior management level, including gender, ethnicity, and disability representation.',
                'gri_standard': 'GRI 405-1 · GRI 406-1',
                'timeline_days': 120,
                'effort': 'Medium',
                'quick_win': 'Publish current demographic data and set 3-year representation targets.',
                'title_tr': 'Çeşitlilik, Eşitlik ve Kapsayıcılık Hedefleri Belirleyin',
                'description_tr': 'Sosyal performans güçlü. Yönetim kurulu ve üst yönetim düzeyinde cinsiyet, etnik köken ve engelli temsilini kapsayan DEI hedeflerini resmileştirin.',
                'quick_win_tr': 'Mevcut demografik verileri yayımlayın ve 3 yıllık temsil hedefleri belirleyin.',
            },
        ],
        'excellent': [
            {
                'title': 'Benchmark Against UN SDGs and Social Value Reporting',
                'description': 'Your answers show mature social practice. Quantify your social value creation using SROI methodology and map all programmes directly to the SDGs for investor and donor reporting.',
                'gri_standard': 'GRI 413-1 · SDGs 1,3,8,10',
                'timeline_days': 270,
                'effort': 'High',
                'quick_win': 'Commission a social value assessment (SROI) for the flagship community programme.',
                'title_tr': 'BM Sürdürülebilir Kalkınma Amaçları ve Sosyal Değer Raporlamasına Göre Kıyaslama Yapın',
                'description_tr': 'Yanıtlarınız olgun sosyal uygulamalar gösteriyor. Yarattığınız sosyal değeri SROI metodolojisiyle ölçün; yatırımcı ve bağışçı raporlaması için tüm programları doğrudan Sürdürülebilir Kalkınma Amaçları ile eşleştirin.',
                'quick_win_tr': 'Öncü toplum programınız için bir sosyal değer değerlendirmesi (SROI) yaptırın.',
            },
        ],
    },

    'general': {
        'critical': [
            {
                'title': 'Build an ESG Data Infrastructure',
                'description': 'Sector-specific ESG data is not systematically collected. Implement a dedicated ESG data management system and assign ownership for each metric.',
                'gri_standard': 'GRI 2-3',
                'timeline_days': 90,
                'effort': 'Medium',
                'quick_win': 'Map all required sector KPIs and assign a data owner per metric within 30 days.',
                'title_tr': 'ESG Veri Altyapısı Kurun',
                'description_tr': 'Sektöre özgü ESG verileri sistematik olarak toplanmıyor. Bu iş için bir ESG veri yönetim sistemi kurun ve her metriğe bir sorumlu atayın.',
                'quick_win_tr': "30 gün içinde gerekli tüm sektör KPI'larını haritalandırın ve her metriğe bir veri sorumlusu atayın.",
            },
        ],
        'initial': [
            {
                'title': 'Develop Sector-Specific Sustainability Targets',
                'description': 'Generic ESG targets do not reflect the material risks of your sector. Benchmark against sector peers and define at least 3 sector-specific KPIs.',
                'gri_standard': 'GRI 3-3',
                'timeline_days': 90,
                'effort': 'Medium',
                'quick_win': 'Review the relevant GRI Sector Standard and identify the top 5 material topics.',
                'title_tr': 'Sektöre Özgü Sürdürülebilirlik Hedefleri Geliştirin',
                'description_tr': 'Genel ESG hedefleri sektörünüzün önemli risklerini yansıtmıyor. Sektördeki benzer şirketlerle kıyaslama yapın ve sektöre özgü en az 3 KPI tanımlayın.',
                'quick_win_tr': 'İlgili GRI Sektör Standardını inceleyin ve en önemli 5 konuyu belirleyin.',
            },
        ],
        'developing': [
            {
                'title': 'Engage Industry Associations & Peer Benchmarking',
                'description': 'Sector performance is developing. Join an industry sustainability coalition (e.g., sector-specific CEO groups) to access benchmarking data and collaborative targets.',
                'gri_standard': 'GRI 2-28',
                'timeline_days': 180,
                'effort': 'Low',
                'quick_win': 'Identify and attend 2 sector sustainability forums this year.',
                'title_tr': 'Sektör Birliklerine Katılın ve Benzer Şirketlerle Kıyaslama Yapın',
                'description_tr': 'Sektör performansı gelişiyor. Kıyaslama verilerine ve ortak hedeflere erişmek için bir sektör sürdürülebilirlik koalisyonuna (ör. sektöre özgü CEO grupları) katılın.',
                'quick_win_tr': 'Bu yıl 2 sektörel sürdürülebilirlik forumu belirleyip katılın.',
            },
        ],
        'good': [
            {
                'title': 'Pursue Sector-Specific Certification or Rating',
                'description': 'Strong sector performance is in place. Pursue a sector-recognised sustainability certification or rating (e.g., EcoVadis, MSCI ESG, CDP) to validate progress externally.',
                'gri_standard': 'GRI 2-5',
                'timeline_days': 270,
                'effort': 'Medium',
                'quick_win': 'Complete the EcoVadis self-assessment this quarter.',
                'title_tr': 'Sektöre Özgü Sertifika veya Derecelendirme Alın',
                'description_tr': 'Güçlü bir sektör performansı mevcut. İlerlemenizi dışarıdan doğrulatmak için sektörde tanınan bir sürdürülebilirlik sertifikası veya derecelendirmesi (ör. EcoVadis, MSCI ESG, CDP) alın.',
                'quick_win_tr': 'EcoVadis öz değerlendirmesini bu çeyrekte tamamlayın.',
            },
        ],
        'excellent': [
            {
                'title': 'Lead Sector Transformation Initiatives',
                'description': 'Your answers show mature practice on the topics of your sector. Take an active role in industry standard-setting groups and share best practices through published case studies.',
                'gri_standard': 'GRI 2-28 · GRI 2-29',
                'timeline_days': 365,
                'effort': 'Low',
                'quick_win': 'Publish a sector sustainability best-practice case study.',
                'title_tr': 'Sektör Dönüşümüne Öncülük Edin',
                'description_tr': 'Yanıtlarınız sektörünüze özgü konularda olgun uygulamalar gösteriyor. Sektörün standart belirleme gruplarında aktif rol alın ve en iyi uygulamaları vaka çalışmaları yayımlayarak paylaşın.',
                'quick_win_tr': 'Sektörünüzdeki en iyi sürdürülebilirlik uygulamasına dair bir vaka çalışması yayımlayın.',
            },
        ],
    },
}

# Aliases for sector types → map to 'general'
# Fix M-01: use dict() shallow copy so each alias gets its own mapping object.
# The previous _RECS[_k] = _RECS['general'] made ALL aliases share the SAME dict
# reference — mutating one sector's entry at runtime would corrupt all others.
for _k in ('sector_agri', 'sector_finance', 'sector_construction',
           'sector_manufacturing', 'sector_health', 'sector_tech', 'sector_retail'):
    _RECS[_k] = dict(_RECS['general'])


# ── Public API ─────────────────────────────────────────────────────────────

# Fix #1: _priority was defined AFTER the function that calls it.
# Moved here so the call site is always below the definition.
def _priority(pct: float) -> str:
    if pct < 40:  return 'High'
    if pct < 65:  return 'Medium'
    return 'Low'


def get_recommendations_for_category(name: str, pct: float, lang: str = 'en') -> list:
    """
    Return a list of recommendation dicts for the given category name and
    percentage score. Returns at most 2 recommendations per category to keep
    the report concise.

    Texts are in `lang` ('tr' or 'en').  `title_tr` and `title_en` are always
    included, so an action saved in one language is recognised in the other.
    """
    cat_type = _cat_type(name)
    # Fix #2: if cat_type somehow falls outside the known set, log a warning
    # so it's visible in the deployment logs rather than silently using 'general'.
    if cat_type not in _RECS:
        _log.warning(
            'get_recommendations_for_category: unrecognised cat_type %r for '
            'category %r — falling back to "general"', cat_type, name
        )
    band = _band(pct)
    pool = _RECS.get(cat_type, _RECS['general']).get(band, [])
    suffix = '_tr' if lang == 'tr' else ''
    recs = []
    for r in pool[:2]:
        recs.append({
            'category':      name,
            'priority':      _priority(pct),
            'gri_standard':  r.get('gri_standard', ''),
            'title':         r['title' + suffix],
            'title_tr':      r['title_tr'],
            'title_en':      r['title'],
            'description':   r['description' + suffix],
            'quick_win':     r['quick_win' + suffix],
            'timeline_days': r.get('timeline_days', 90),
            'effort':        r.get('effort', 'Medium'),
            'score_pct':     round(pct),
        })
    return recs


_GENERAL_NARRATIVES = {
    'en': {
        'critical':   'A score of {pct}% shows that most of the practices this questionnaire asks about are not in place yet. Start with the lowest-scoring categories and name an owner for each of them.',
        'initial':    'A score of {pct}% shows that work has started but is still partial. Put the commitments in writing, name owners and begin with the lowest-scoring categories.',
        'developing': 'At {pct}%, the basics are in place. Improve the categories that score lowest and keep evidence of what is done.',
        'good':       'A score of {pct}% is a strong result. Close the remaining gaps in the lower-scoring categories and review the evidence regularly.',
        'excellent':  'A score of {pct}% shows that almost all of the practices this questionnaire asks about are in place. Keep them up to date and repeat the assessment regularly.',
    },
    'tr': {
        'critical':   '%{pct} puan, bu anketin sorduğu uygulamaların çoğunun henüz yerleşmediğini gösteriyor. En düşük puanlı kategorilerden başlayın ve her birine bir sorumlu atayın.',
        'initial':    '%{pct} puan, çalışmaların başladığını ancak henüz kısmi kaldığını gösteriyor. Taahhütleri yazılı hale getirin, sorumluları belirleyin ve en düşük puanlı kategorilerden başlayın.',
        'developing': '%{pct} puan ile temel uygulamalar yerinde. En düşük puanlı kategorileri iyileştirin ve yapılanların kanıtlarını saklayın.',
        'good':       '%{pct} puan güçlü bir sonuç. Daha düşük puanlı kategorilerde kalan eksikleri kapatın ve kanıtları düzenli olarak gözden geçirin.',
        'excellent':  '%{pct} puan, bu anketin sorduğu uygulamaların neredeyse tamamının yerinde olduğunu gösteriyor. Uygulamaları güncel tutun ve değerlendirmeyi düzenli olarak tekrarlayın.',
    },
}


def maturity_narrative(pct: float, lang: str = 'en', esg: bool = True) -> str:
    """Return a one-paragraph interpretation of the score for use in reports.

    `esg=False` is for a survey about another subject: the text then speaks of
    "this questionnaire" instead of ESG practice.

    The score comes from the company's own answers. The text must not claim more than that: no
    comparison with other companies (there is none), no compliance, nothing "confirmed"."""
    band = _band(pct)
    if not esg:
        return _GENERAL_NARRATIVES.get(lang, _GENERAL_NARRATIVES['en'])[band].format(pct=round(pct))
    narratives = {
        'en': {
            'critical':   f'Your current score of {round(pct)}% indicates that foundational ESG practices are largely absent. Immediate action is required to establish basic governance, measurement, and disclosure processes before regulatory and investor expectations intensify.',
            'initial':    f'A score of {round(pct)}% suggests that ESG efforts are underway but remain fragmented and informal. The priority is to formalise commitments, assign ownership, and begin systematic data collection.',
            'developing': f'At {round(pct)}%, your organisation has solid ESG foundations in place. The focus should shift from establishment to performance improvement — tightening targets, expanding scope, and improving disclosure quality.',
            'good':       f'According to your answers, a score of {round(pct)}% means that good ESG practice is in place in most areas. Key priorities are third-party assurance, deeper supply-chain engagement, and alignment with advanced frameworks such as TCFD and CSRD.',
            'excellent':  f'According to your answers, a score of {round(pct)}% means that most of the ESG practices asked about are in place. Your challenge is to maintain momentum, drive industry-level change, and move towards integrated value reporting that connects financial and non-financial performance.',
        },
        'tr': {
            'critical':   f'Mevcut %{round(pct)} puanınız, temel ESG uygulamalarının büyük ölçüde eksik olduğunu göstermektedir. Düzenleyici ve yatırımcı beklentileri yoğunlaşmadan önce temel yönetişim, ölçüm ve açıklama süreçlerini oluşturmak için acil eylem gerekmektedir.',
            'initial':    f'%{round(pct)} puanı, ESG çalışmalarının başladığını ancak parçalı ve gayri resmi kaldığını göstermektedir. Öncelik, taahhütleri resmileştirmek, sorumluluk atamak ve sistematik veri toplamaya başlamaktır.',
            'developing': f'%{round(pct)} ile kuruluşunuz sağlam ESG temelleri atmıştır. Odak noktası artık oluşturma yerine performans iyileştirmesine kaymalıdır — hedeflerin sıkılaştırılması, kapsam genişlemesi ve açıklama kalitesinin artırılması.',
            'good':       f'Yanıtlarınıza göre %{round(pct)} puan, çoğu alanda iyi ESG uygulamalarının yerinde olduğunu göstermektedir. Temel öncelikler, üçüncü taraf güvencesi, daha derin tedarik zinciri etkileşimi ve TCFD ile CSRD gibi gelişmiş çerçevelerle uyumdur.',
            'excellent':  f'Yanıtlarınıza göre %{round(pct)} puan, sorulan ESG uygulamalarının büyük bölümünün yerinde olduğunu göstermektedir. Bundan sonraki adım ivmeyi korumak, sektör düzeyinde değişimi yönlendirmek ve finansal ile finansal olmayan performansı birbirine bağlayan entegre değer raporlamasına geçmektir.',
        },
    }
    return narratives.get(lang, narratives['en'])[band]
