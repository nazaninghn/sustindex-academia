'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { addressIn, hasTwoLanguages, isTurkishAddress } from '@/lib/site-paths';
import { currentLang, rememberLang } from '@/lib/ui-lang';

/* ============================================================
   Translations — English + Türkçe
   ============================================================ */
const TRANSLATIONS: Record<string, { en: string; tr: string }> = {
  /* Nav */
  nav_platform:    { en: 'Platform',    tr: 'Platform' },
  nav_methodology: { en: 'Methodology', tr: 'Metodoloji' },
  nav_about:       { en: 'About',       tr: 'Hakkımızda' },
  nav_signin:      { en: 'Sign in',     tr: 'Giriş yap' },
  nav_get_started: { en: 'Get started', tr: 'Başlayın' },
  nav_overview:    { en: 'Overview',    tr: 'Genel bakış' },
  nav_surveys:     { en: 'Surveys',     tr: 'Anketler' },
  nav_results:     { en: 'Results',     tr: 'Sonuçlar' },
  nav_history:     { en: 'History',     tr: 'Geçmiş' },
  nav_menu_open:   { en: 'Open menu',   tr: 'Menüyü aç' },
  nav_menu_close:  { en: 'Close menu',  tr: 'Menüyü kapat' },
  nav_back_home:   { en: 'Back to home', tr: 'Ana sayfaya dön' },
  nav_courses:     { en: 'Courses',      tr: 'Kurslar' },
  nav_logout:      { en: 'Log out',      tr: 'Çıkış yap' },

  /* Courses */
  // Fix MEDIUM: removed hardcoded "8 courses" — count comes from the API dynamically.
  courses_eyebrow: { en: 'E-Learning',   tr: 'E-Öğrenme' },
  courses_count:   { en: 'courses',      tr: 'kurs' },
  courses_h_1:     { en: 'Sustainability',          tr: 'Sürdürülebilirlik' },
  courses_h_2:     { en: 'mastery,',                tr: 'uzmanlığı,' },
  courses_h_3:     { en: 'self-paced.',             tr: 'kendi hızınızda.' },
  courses_desc: {
    en: 'Curated courses on ESG frameworks, carbon accounting, and reporting standards. Designed for sustainability teams, finance leads, and board members.',
    tr: 'ESG çerçeveleri, karbon muhasebesi ve raporlama standartları üzerine seçkin kurslar. Sürdürülebilirlik ekipleri, finans liderleri ve yönetim kurulu üyeleri için tasarlanmıştır.',
  },
  courses_filter_all:    { en: 'All',         tr: 'Tümü' },
  courses_filter_active: { en: 'In progress', tr: 'Devam eden' },
  courses_filter_done:   { en: 'Completed',   tr: 'Tamamlandı' },
  courses_filter_new:    { en: 'New',         tr: 'Yeni' },
  courses_modules:       { en: 'modules',     tr: 'modül' },
  courses_resume:        { en: 'Resume',      tr: 'Devam Et' },
  courses_start:         { en: 'Start',       tr: 'Başla' },
  courses_review:        { en: 'Review',      tr: 'Gözden geçir' },
  courses_level_beg:     { en: 'Beginner',    tr: 'Başlangıç' },
  courses_level_int:     { en: 'Intermediate',tr: 'Orta' },
  courses_level_adv:     { en: 'Advanced',    tr: 'İleri' },
  courses_results:       { en: 'results',     tr: 'sonuç' },
  courses_empty:         { en: 'No courses found in this category.', tr: 'Bu kategoride kurs bulunamadı.' },
  // Fix R4-H-02: distinct error message when the courses API call fails
  courses_load_error:    { en: 'Courses could not be loaded. Please try again later.', tr: 'Kurslar yüklenemedi. Lütfen daha sonra tekrar deneyin.' },

  course_2_t: { en: 'GRI Standards Deep-Dive',         tr: 'GRI Standartları Derinlemesine' },
  course_2_d: { en: 'Master the Global Reporting Initiative framework for sustainability disclosures.', tr: 'Sürdürülebilirlik açıklamaları için GRI çerçevesinde uzmanlaşın.' },
  course_3_t: { en: 'Carbon Accounting · Scope 1–3',  tr: 'Karbon Muhasebesi · Kapsam 1–3' },
  course_3_d: { en: 'Measure, calculate, and disclose your full emissions inventory.', tr: 'Tam emisyon envanterinizi ölçün, hesaplayın ve açıklayın.' },
  course_4_t: { en: 'ESG Reporting for Boards',        tr: 'Yönetim Kurulları için ESG Raporlama' },
  course_4_d: { en: 'How to brief directors and prepare board-grade sustainability disclosures.', tr: 'Yöneticilerin nasıl bilgilendirileceği ve yönetim kurulu seviyesinde sürdürülebilirlik açıklamalarının hazırlanması.' },
  course_5_t: { en: 'Double Materiality Assessment',   tr: 'Çift Önemlilik Değerlendirmesi' },
  course_5_d: { en: 'Identify, evaluate, and prioritize material ESG topics for your organization.', tr: 'Kuruluşunuz için önemli ESG konularını belirleyin, değerlendirin ve önceliklendirin.' },
  course_6_t: { en: 'Stakeholder Engagement Strategy', tr: 'Paydaş Katılım Stratejisi' },
  course_6_d: { en: 'Frameworks for meaningful dialogue with internal and external stakeholders.', tr: 'İç ve dış paydaşlarla anlamlı diyalog için çerçeveler.' },
  course_7_t: { en: 'SASB Industry Standards',         tr: 'SASB Sektör Standartları' },
  course_7_d: { en: 'Industry-specific sustainability metrics aligned with financial materiality.', tr: 'Finansal önemlilikle uyumlu sektöre özgü sürdürülebilirlik metrikleri.' },
  course_8_t: { en: 'CSRD & EU Taxonomy',              tr: 'CSRD ve AB Taksonomisi' },
  course_8_d: { en: "Navigate Europe's sustainability reporting directive and taxonomy.", tr: "Avrupa'nın sürdürülebilirlik raporlama direktifi ve taksonomisinde yön bulun." },

  /* Hero */
  hero_pill:     { en: 'Sustainability Index Platform',  tr: 'Sürdürülebilirlik Endeksi Platformu' },
  hero_h_1:      { en: 'Your sustainability,',           tr: 'Sürdürülebilirliğiniz,' },
  hero_h_2:      { en: 'indexed.',                       tr: 'endekslendi.' },
  hero_cta_main: { en: 'Start Assessment', tr: 'Değerlendirmeye Başla' },
  hero_cta_alt:  { en: 'View Dashboard',   tr: 'Paneli Görüntüle' },
  /* Hero (homepage redesign) */
  hx_tag_assess:   { en: 'Assessment',            tr: 'Değerlendirme' },
  hx4_pill:        { en: 'Sustainability Assessment Platform', tr: 'Sürdürülebilirlik Değerlendirme Platformu' },
  /* Bento section below the hero */
  hx5_label:       { en: 'Assessment Process',   tr: 'Değerlendirme Süreci' },
  hx5_h1:          { en: 'Explore Our',          tr: 'Sürdürülebilirlik' },
  hx5_h2:          { en: 'Sustainability Assessment', tr: 'Değerlendirmemizi Keşfedin' },
  hx5_sub:         { en: 'Discover how SustIndex helps organizations evaluate sustainability performance through structured questionnaires and comprehensive reporting.', tr: 'SustIndex’in kuruluşların sürdürülebilirlik performansını yapılandırılmış anketler ve kapsamlı raporlama ile nasıl değerlendirdiğini keşfedin.' },
  hx5_notch:       { en: 'Explore our process',  tr: 'Sürecimizi keşfedin' },
  hx5_step:        { en: 'Show topic',           tr: 'Konuyu göster' },
  hx5_s1_t:        { en: 'Comprehensive Sustainability Assessment', tr: 'Kapsamlı Sürdürülebilirlik Değerlendirmesi' },
  hx5_s1_d:        { en: "A structured questionnaire across governance, environmental, social and economic dimensions to assess your organization's performance.", tr: 'Kuruluşunuzun performansını değerlendirmek için yönetişim, çevre, sosyal ve ekonomik boyutları kapsayan yapılandırılmış bir anket.' },
  hx5_s2_t:        { en: 'Environmental, Social & Governance', tr: 'Çevresel, Sosyal ve Yönetişim' },
  hx5_s2_d:        { en: 'See your results broken down by environmental, social and governance pillars, together with an overall letter grade.', tr: 'Sonuçlarınızı çevresel, sosyal ve yönetişim sütunlarına göre ayrıştırılmış ve genel bir harf notuyla birlikte görün.' },
  hx5_s3_t:        { en: 'Structured Sustainability Reports', tr: 'Yapılandırılmış Sürdürülebilirlik Raporları' },
  hx5_s3_d:        { en: 'Receive a structured report with prioritized, GRI-aligned recommendations and an action plan to close your gaps.', tr: 'Boşluklarınızı kapatmak için önceliklendirilmiş, GRI uyumlu öneriler ve bir eylem planı içeren yapılandırılmış bir rapor alın.' },
  hx5_gri_t:       { en: 'GRI-Based Questionnaire', tr: 'GRI Tabanlı Anket' },
  hx5_gri_d:       { en: 'GRI references appear alongside the questions, with sector-specific modules for your industry.', tr: 'GRI referansları sorularla birlikte görünür; sektörünüze özel modüller de sunulur.' },
  hx5_ins_t:       { en: 'Sustainability Performance Evaluation', tr: 'Sürdürülebilirlik Performans Değerlendirmesi' },
  hx5_ins_d:       { en: 'Answer the questionnaire, see how your organization scores, and know where to improve.', tr: 'Anketi yanıtlayın, kuruluşunuzun nasıl puan aldığını görün ve nerede gelişebileceğinizi öğrenin.' },
  /* ESG explainer */
  hx6_esg_t:       { en: 'Understanding ESG',    tr: 'ESG’yi Anlamak' },
  hx6_esg_s:       { en: 'Three key dimensions of sustainability performance.', tr: 'Sürdürülebilirlik performansının üç temel boyutu.' },
  hx6_e_d:         { en: 'Environmental impact, natural resources, energy, emissions, and biodiversity.', tr: 'Çevresel etki, doğal kaynaklar, enerji, emisyonlar ve biyoçeşitlilik.' },
  hx6_s_d:         { en: 'People, employees, human rights, communities, and social responsibility.', tr: 'İnsanlar, çalışanlar, insan hakları, topluluklar ve sosyal sorumluluk.' },
  hx6_g_d:         { en: 'Leadership, business ethics, transparency, accountability, and organizational oversight.', tr: 'Liderlik, iş etiği, şeffaflık, hesap verebilirlik ve kurumsal gözetim.' },
  hx6_rel:         { en: 'ESG describes what is measured. GRI Standards are a framework for how it is reported. SustIndex brings them together:', tr: 'ESG neyin ölçüldüğünü anlatır. GRI Standartları ise bunun nasıl raporlanacağına dair bir çerçevedir. SustIndex ikisini bir araya getirir:' },
  hx6_c2:          { en: 'E/S/G results',        tr: 'E/S/G sonuçları' },
  hx3_m1:          { en: 'Comprehensive Sustainability Assessment', tr: 'Kapsamlı Sürdürülebilirlik Değerlendirmesi' },
  hx3_m2:          { en: 'GRI Standards & Reporting',               tr: 'GRI Standartları ve Raporlama' },
  hx3_m3:          { en: 'ESG Performance Evaluation',              tr: 'ESG Performans Değerlendirmesi' },
  hx3_m4:          { en: 'Sector-Specific Questionnaires',          tr: 'Sektöre Özel Anketler' },
  hx3_m5:          { en: 'Sustainability Performance Insights',     tr: 'Sürdürülebilirlik Performans İçgörüleri' },
  hx3_m6:          { en: 'Structured Sustainability Reports',       tr: 'Yapılandırılmış Sürdürülebilirlik Raporları' },
  hx3_m7:          { en: 'Environmental, Social & Governance',      tr: 'Çevresel, Sosyal ve Yönetişim' },
  hx3_m8:          { en: 'Data-Driven Sustainability Insights',     tr: 'Veri Odaklı Sürdürülebilirlik İçgörüleri' },
  hx2_h1a:         { en: 'Measure Your Sustainability.', tr: 'Sürdürülebilirliğinizi Ölçün.' },
  hx2_h1b:         { en: 'Understand Your Impact.',      tr: 'Etkinizi Anlayın.' },
  hx2_sub:         { en: "Complete a comprehensive sustainability questionnaire, assess your organization's performance, and receive a structured sustainability report with meaningful insights.", tr: 'Kapsamlı bir sürdürülebilirlik anketini tamamlayın, kuruluşunuzun performansını değerlendirin ve anlamlı içgörüler içeren yapılandırılmış bir sürdürülebilirlik raporu alın.' },
  hx2_cta1:        { en: 'Start Your Assessment',  tr: 'Değerlendirmenizi Başlatın' },
  hx2_cta2:        { en: 'Explore Methodology',    tr: 'Metodolojiyi Keşfedin' },
  hx2_s1:          { en: 'Complete the questionnaire', tr: 'Anketi tamamlayın' },
  hx2_s2:          { en: 'Assess your performance',    tr: 'Performansınızı değerlendirin' },
  hx2_s3:          { en: 'Receive your report',        tr: 'Raporunuzu alın' },
  hx2_c1_t:        { en: 'GRI-based questionnaire',    tr: 'GRI tabanlı anket' },
  hx2_c1_d:        { en: 'Sector-aware questions',     tr: 'Sektöre duyarlı sorular' },
  hx2_c2_t:        { en: 'Structured report',          tr: 'Yapılandırılmış rapor' },
  hx2_c2_d:        { en: 'E/S/G breakdown & recommendations', tr: 'E/S/G dağılımı ve öneriler' },
  /* what screen readers say for pictures and groups of the landing page */
  hx2_a_pictures:  { en: 'Pictures about sustainability', tr: 'Sürdürülebilirlik görselleri' },
  hx2_a_picture:   { en: 'Show picture {n} of {of}',   tr: '{of} görselden {n}. görseli göster' },
  hx2_a_steps:     { en: 'How it works',               tr: 'Nasıl çalışır' },
  hx2_a_focus:     { en: 'Focus areas',                tr: 'Odak alanları' },
  hx2_a_seal:      { en: 'Sustindex: sustainability, ESG, GRI', tr: 'Sustindex: sürdürülebilirlik, ESG, GRI' },
  hx2_a_topics:    { en: 'Topics',                     tr: 'Konular' },
  hx2_a_checklist: { en: 'Drawing of a clipboard with a checklist and a pen', tr: 'Kontrol listeli pano ve kalem çizimi' },
  hx2_bubble:      { en: 'At the end of the assessment, you receive a structured sustainability report.', tr: 'Değerlendirme sonunda yapılandırılmış bir sürdürülebilirlik raporu alırsınız.' },
  cta_short:     { en: 'Ready to begin?',  tr: 'Başlamaya hazır mısınız?' },
  cta_desc_short:{ en: 'Free to start. No card, no setup.', tr: 'Ücretsiz başlayın. Kart yok, kurulum yok.' },

  /* Homepage: Mission collage captions */
  mission_transform: { en: 'Transformation',    tr: 'Dönüşüm' },
  mission_circular:  { en: 'Circular Economy',  tr: 'Döngüsel Ekonomi' },

  /* Homepage: How we help carousel */
  how_help_h:    { en: 'How we help',       tr: 'Nasıl yardımcı oluyoruz' },
  how_help_prev: { en: 'Previous',          tr: 'Önceki' },
  how_help_next: { en: 'Next',              tr: 'Sonraki' },

  /* Pillars */
  pillar_env:     { en: 'Environmental', tr: 'Çevresel' },
  pillar_soc:     { en: 'Social',        tr: 'Sosyal' },
  pillar_gov:     { en: 'Governance',    tr: 'Yönetişim' },
  pillar_env_sub: { en: 'Planet impact',      tr: 'Gezegen üzerindeki etki' },
  pillar_soc_sub: { en: 'People first',       tr: 'Önce insan' },
  pillar_gov_sub: { en: 'Ethical leadership', tr: 'Etik liderlik' },

  /* Methodology steps */
  meth_process: { en: 'Assessment process', tr: 'Değerlendirme süreci' },
  step_1_t: { en: 'Register',  tr: 'Kayıt ol' },
  step_1_d: { en: 'Create your account in under a minute.',          tr: 'Hesabınızı bir dakikadan kısa sürede oluşturun.' },
  step_2_t: { en: 'Answer',    tr: 'Yanıtla' },
  step_2_d: { en: 'Respond to 12 indicators across E·S·G.',           tr: 'Ç·S·Y arasında 12 göstergeyi yanıtlayın.' },
  step_3_t: { en: 'Get Report', tr: 'Rapor Al' },
  step_3_d: { en: 'Receive your calculated score and download the executive-grade PDF.', tr: 'Hesaplanan puanınızı alın ve yönetici seviyesinde PDF\'inizi indirin.' },

  /* Footer */
  foot_platform:   { en: 'Platform',    tr: 'Platform' },
  foot_overview:   { en: 'Overview',    tr: 'Genel bakış' },
  foot_methodology:{ en: 'Methodology', tr: 'Metodoloji' },
  foot_assessments:{ en: 'Assessments', tr: 'Değerlendirmeler' },
  foot_reports:    { en: 'Reports',     tr: 'Raporlar' },
  foot_priv:       { en: 'Privacy',     tr: 'Gizlilik' },
  foot_terms:      { en: 'Terms',       tr: 'Şartlar' },
  foot_cookies:    { en: 'Cookies',     tr: 'Çerezler' },
  // Fix L-05: use {year} placeholder — evaluated by t() at render time so the
  // year is always current even in long-running server processes.
  // (Template literals in object literals are evaluated once at module load time,
  //  which would show the wrong year after midnight on 31 Dec.)
  foot_copy: {
    en: '© {year} Sustindex · Academia Danışmanlık',
    tr: '© {year} Sustindex · Academia Danışmanlık',
  },

  /* Shared error messages */
  // Fix R5-M-06: HTTP 429 throttle response needs user-friendly copy
  err_throttle:  { en: 'Too many attempts. Please wait a moment before trying again.', tr: 'Çok fazla deneme. Lütfen bir süre bekleyip tekrar deneyin.' },
  // Fix R5-L-08: loading state shared key
  t_loading_auth: { en: 'LOADING…', tr: 'YÜKLENİYOR…' },

  /* Login */
  login_eyebrow:  { en: 'Welcome back',             tr: 'Tekrar hoş geldiniz' },
  login_title:    { en: 'Sign in.',                  tr: 'Giriş yapın.' },
  login_desc:     { en: 'Continue your sustainability assessment, or pick up where you left off.', tr: 'Sürdürülebilirlik değerlendirmenize devam edin veya kaldığınız yerden başlayın.' },
  login_username: { en: 'Username',                 tr: 'Kullanıcı adı' },
  login_password: { en: 'Password',                 tr: 'Şifre' },
  login_forgot:   { en: 'Forgot it?',               tr: 'Unuttunuz mu?' },
  login_submit:   { en: 'Sign in',                  tr: 'Giriş yap' },
  login_create:   { en: 'Create an account',        tr: 'Hesap oluşturun' },
  login_google:        { en: 'Continue with Google',  tr: 'Google ile devam et' },
  login_google_wait:   { en: 'Connecting to Google…', tr: 'Google’a bağlanılıyor…' },
  g_err_cancel:        { en: 'Google sign-in was cancelled.', tr: 'Google ile giriş iptal edildi.' },
  g_err_popup:         { en: 'The Google sign-in window was blocked. Allow pop-ups for this site and try again.', tr: 'Google giriş penceresi engellendi. Bu site için açılır pencerelere izin verip tekrar deneyin.' },
  g_err_unconfigured:  { en: 'Google sign-in is not set up yet. Please use your username and password.', tr: 'Google ile giriş henüz yapılandırılmadı. Lütfen kullanıcı adı ve şifrenizle giriş yapın.' },
  g_err_unavailable:   { en: 'Could not load Google sign-in. Check your connection and try again.', tr: 'Google girişi yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.' },
  g_err_unverified:    { en: 'Your Google email address is not verified, so it cannot be used to sign in.', tr: 'Google e-posta adresiniz doğrulanmamış; bu nedenle giriş için kullanılamaz.' },
  g_err_admin:         { en: 'Administrator accounts cannot use Google sign-in. Please sign in with your password.', tr: 'Yönetici hesapları Google ile giriş yapamaz. Lütfen şifrenizle giriş yapın.' },
  g_err_disabled:      { en: 'This account is disabled.', tr: 'Bu hesap devre dışı.' },
  g_err_generic:       { en: 'Google sign-in failed. Please try again.', tr: 'Google ile giriş başarısız oldu. Lütfen tekrar deneyin.' },
  g_err_state:         { en: 'Google sign-in could not be verified. Please try again.', tr: 'Google girişi doğrulanamadı. Lütfen tekrar deneyin.' },
  g_link_eyebrow:      { en: 'Link Google account', tr: 'Google hesabını bağla' },
  g_link_title:        { en: 'Confirm it’s you.', tr: 'Siz olduğunuzu doğrulayın.' },
  g_link_desc:         { en: 'A SustIndex account for {email} already exists. Enter that account’s password to link your Google account. Nothing is linked until you confirm.', tr: '{email} için bir SustIndex hesabı zaten var. Google hesabınızı bağlamak için o hesabın şifresini girin. Siz onaylamadan hiçbir şey bağlanmaz.' },
  g_link_confirm:      { en: 'I confirm I want to link my Google account to this SustIndex account.', tr: 'Google hesabımı bu SustIndex hesabına bağlamak istediğimi onaylıyorum.' },
  g_link_submit:       { en: 'Link and sign in', tr: 'Bağla ve giriş yap' },
  g_link_submitting:   { en: 'Linking…', tr: 'Bağlanıyor…' },
  g_link_cancel:       { en: 'Cancel', tr: 'Vazgeç' },
  g_link_forgot:       { en: 'Forgot your password? Reset it first.', tr: 'Şifrenizi mi unuttunuz? Önce sıfırlayın.' },
  g_err_link_pw:       { en: 'That password is incorrect.', tr: 'Bu şifre yanlış.' },
  g_err_link_expired:  { en: 'The linking request expired. Please start again with Google.', tr: 'Bağlama isteğinin süresi doldu. Lütfen Google ile yeniden başlayın.' },
  g_err_link_nopw:     { en: 'This account has no password yet. Use “Forgot your password?” to set one, then link Google.', tr: 'Bu hesabın henüz şifresi yok. “Şifrenizi mi unuttunuz?” ile bir şifre belirleyin, ardından Google’ı bağlayın.' },
  g_err_already:       { en: 'This Google account is already linked to another SustIndex account.', tr: 'Bu Google hesabı zaten başka bir SustIndex hesabına bağlı.' },
  login_secure:   { en: 'Secure',                   tr: 'Güvenli' },

  /* Register */
  reg_top_member: { en: 'Already a member?',       tr: 'Zaten üye misiniz?' },
  reg_eyebrow:    { en: 'Create account · Free',   tr: 'Hesap oluştur · Ücretsiz' },
  reg_title_1:    { en: 'Get your',                tr: 'İlk puanınızı' },
  reg_title_2:    { en: 'first score',             tr: 'kendi hızınızda' },
  reg_title_3:    { en: 'at your own pace.',       tr: 'alın.' },
  reg_desc:       { en: 'Set up your organization, complete your first assessment, and download a professional report — all without leaving the platform.', tr: 'Kuruluşunuzu kurun, ilk değerlendirmenizi tamamlayın ve profesyonel bir raporu — platformdan çıkmadan — indirin.' },
  reg_sec_1_t:    { en: 'Account',      tr: 'Hesap' },
  reg_sec_1_s:    { en: 'Your login credentials', tr: 'Giriş bilgileriniz' },
  reg_sec_2_t:    { en: 'Personal',     tr: 'Kişisel' },
  reg_sec_2_s:    { en: "Who's filling this out", tr: 'Formu kim dolduruyor' },
  reg_sec_3_t:    { en: 'Organization', tr: 'Kuruluş' },
  reg_sec_3_s:    { en: 'The entity being assessed', tr: 'Değerlendirilen kuruluş' },
  reg_sec_4_t:    { en: 'Security',     tr: 'Güvenlik' },
  reg_sec_4_s:    { en: 'Choose a strong password', tr: 'Güçlü bir şifre seçin' },
  reg_username:   { en: 'Username',     tr: 'Kullanıcı adı' },
  reg_email:      { en: 'Email',        tr: 'E-posta' },
  reg_first:      { en: 'First name',   tr: 'Ad' },
  reg_last:       { en: 'Last name',    tr: 'Soyad' },
  reg_company:    { en: 'Company name', tr: 'Şirket adı' },
  reg_phone:      { en: 'Phone',        tr: 'Telefon' },
  reg_pw:         { en: 'Password',     tr: 'Şifre' },
  reg_pw_confirm: { en: 'Confirm password', tr: 'Şifre tekrar' },
  reg_pw_hint:    { en: 'Min. 8 characters', tr: 'En az 8 karakter' },
  reg_pw_again:   { en: 'Repeat password', tr: 'Şifreyi tekrarlayın' },
  reg_legal:      { en: 'By creating an account, you agree to our', tr: 'Hesap oluşturarak şunları kabul ediyorsunuz:' },
  reg_legal_and:  { en: 'and acknowledge our',  tr: 've şunları onaylıyorsunuz:' },
  reg_legal_terms:{ en: 'Terms',          tr: 'Şartlar' },
  reg_legal_priv: { en: 'Privacy Policy', tr: 'Gizlilik Politikası' },
  reg_submit:       { en: 'Create account',  tr: 'Hesap oluştur' },
  reg_pw_mismatch:  { en: 'Passwords do not match.', tr: 'Şifreler eşleşmiyor.' },
  reg_fail:         { en: 'Registration failed. Please check your details.', tr: 'Kayıt başarısız. Lütfen bilgileri kontrol edin.' },
  reg_submitting:   { en: 'Creating…',       tr: 'Oluşturuluyor…' },

  /* Dashboard */
  dash_new:       { en: 'New assessment',    tr: 'Yeni değerlendirme' },
  dash_esg_title: { en: 'Sustainability Assessment 2025', tr: 'Sürdürülebilirlik Değerlendirmesi 2025' },
  dash_view_full: { en: 'View full report',  tr: 'Tam raporu görüntüle' },
  dash_q12026:    { en: 'Q1 2026 Assessment',tr: 'Ç1 2026 Değerlendirmesi' },
  dash_resume_d:  { en: '7 of 12 questions answered. About 8 minutes left.', tr: '12 sorudan 7\'si yanıtlandı. Yaklaşık 8 dakika kaldı.' },
  dash_continue:  { en: 'Continue',          tr: 'Devam' },
  dash_link_1:    { en: 'Browse all surveys',     tr: 'Tüm anketlere göz at' },
  dash_link_2:    { en: 'Assessment history',     tr: 'Değerlendirme geçmişi' },
  dash_link_3:    { en: 'Edit profile',           tr: 'Profili düzenle' },
  dash_link_4:    { en: 'Download last report',   tr: 'Son raporu indir' },
  row_1: { en: 'Sustainability Assessment 2025', tr: 'Sürdürülebilirlik Değerlendirmesi 2025' },
  row_2: { en: 'Mid-year ESG Review',            tr: 'Yıl ortası ESG İncelemesi' },
  row_3: { en: 'Supplier Sustainability Audit',  tr: 'Tedarikçi Sürdürülebilirlik Denetimi' },
  row_4: { en: 'Annual ESG Baseline', tr: 'Yıllık ESG Temel Değerlendirmesi' },

  /* Surveys */
  surv_desc:      { en: 'Each survey is calibrated to a different scope. Start with the core baseline, or jump straight to a focused review.', tr: 'Her anket farklı bir kapsama göre kalibre edilmiştir. Temel değerlendirme ile başlayın veya doğrudan odaklı bir incelemeye geçin.' },
  surv_start_err: { en: 'Could not start. Please try again.',   tr: 'Başlatılamadı. Lütfen tekrar deneyin.' },
  surv_opening:   { en: 'Opening…',                             tr: 'Açılıyor…' },
  surv_questions: { en: 'questions', tr: 'soru' },
  surv_start:     { en: 'Start',     tr: 'Başla' },
  surv_1_t:  { en: 'Sustainability Assessment 2026', tr: 'Sürdürülebilirlik Değerlendirmesi 2026' },
  surv_1_d:  { en: 'Comprehensive ESG evaluation across 12 indicators. Recommended baseline.', tr: '12 gösterge boyunca kapsamlı ESG değerlendirmesi. Önerilen temel ölçüm.' },
  surv_1_tag:{ en: 'Core',        tr: 'Temel' },
  surv_2_t:  { en: 'Supplier ESG Audit', tr: 'Tedarikçi ESG Denetimi' },
  surv_2_d:  { en: 'Lightweight assessment for evaluating supplier sustainability performance.', tr: 'Tedarikçi sürdürülebilirlik performansını değerlendirmek için hafif bir değerlendirme.' },
  surv_2_tag:{ en: 'Tier 2',      tr: 'Kademe 2' },
  surv_3_t:  { en: 'Carbon Footprint Deep-Dive', tr: 'Karbon Ayak İzi Derinlemesine İnceleme' },
  surv_3_d:  { en: 'Scope 1, 2, and 3 emissions inventory with sector-specific weightings.', tr: 'Sektöre özgü ağırlıklarla Kapsam 1, 2 ve 3 emisyon envanteri.' },
  surv_3_tag:{ en: 'Environmental', tr: 'Çevresel' },
  surv_4_t:  { en: 'Governance & Ethics Review', tr: 'Yönetişim ve Etik İncelemesi' },
  surv_4_d:  { en: 'Board independence, ethics programs, and stakeholder reporting depth.', tr: 'Yönetim kurulu bağımsızlığı, etik programlar ve paydaş raporlama derinliği.' },
  surv_4_tag:{ en: 'Governance', tr: 'Yönetişim' },
  surv_5_t:  { en: 'Workforce & D&I Snapshot', tr: 'İşgücü ve Çeşitlilik Görünümü' },
  surv_5_d:  { en: 'Employee wellbeing, diversity metrics, training hours, and safety record.', tr: 'Çalışan refahı, çeşitlilik metrikleri, eğitim saatleri ve güvenlik kaydı.' },
  surv_5_tag:{ en: 'Social',     tr: 'Sosyal' },
  surv_6_t:  { en: 'Annual Disclosure Pack', tr: 'Yıllık Açıklama Paketi' },
  surv_6_d:  { en: 'GRI-aligned annual disclosure for public reporting requirements.', tr: 'Kamu raporlama gereksinimleri için GRI uyumlu yıllık açıklama.' },
  surv_6_tag:{ en: 'Reporting',  tr: 'Raporlama' },

  /* ── Sector-selection modal (branching questionnaire) ────────────────────── */
  surv_sector_title: {
    en: 'Select your industry sector',
    tr: 'Sektörünüzü seçin',
  },
  surv_sector_desc: {
    en: 'Choose the sector that best describes your organization. Common questions will be shown to everyone; sector-specific questions will then be added for your chosen sector.',
    tr: 'Organizasyonunuzu en iyi tanımlayan sektörü seçin. Ortak sorular herkese gösterilir; seçtiğiniz sektöre özgü sorular ayrıca eklenir.',
  },
  surv_sector_universal:    { en: 'General (no specific sector)',     tr: 'Genel (belirli bir sektör yok)' },
  surv_sector_agri:         { en: 'Agriculture & Food',               tr: 'Tarım & Gıda' },
  surv_sector_energy:       { en: 'Energy & Utilities',               tr: 'Enerji & Hizmetler' },
  surv_sector_finance:      { en: 'Financial Services',               tr: 'Finans Hizmetleri' },
  surv_sector_construction: { en: 'Construction & Real Estate',       tr: 'İnşaat & Gayrimenkul' },
  surv_sector_manufacturing:{ en: 'Manufacturing & Industry',         tr: 'İmalat & Sanayi' },
  surv_sector_health:       { en: 'Healthcare & Life Sciences',       tr: 'Sağlık & Yaşam Bilimleri' },
  surv_sector_tech:         { en: 'Technology & Digital',             tr: 'Teknoloji & Dijital' },
  surv_sector_retail:       { en: 'Retail & Trade',                   tr: 'Perakende & Ticaret' },
  surv_sector_confirm:      { en: 'Continue to Assessment',           tr: 'Değerlendirmeye Devam Et' },
  surv_sector_cancel:       { en: 'Cancel',                           tr: 'İptal' },

  /* Questionnaire */
  q_autosaved: { en: 'Auto-saved 2s ago', tr: '2 saniye önce otomatik kaydedildi' },
  q_save_exit: { en: 'Save & exit',       tr: 'Kaydet ve çık' },
  q_question:  { en: 'Does your organization have a formal policy on workplace diversity, equity, and inclusion?', tr: 'Kuruluşunuzun işyerinde çeşitlilik, eşitlik ve kapsayıcılık konusunda resmi bir politikası var mı?' },
  q_hint:      { en: "Select the option that best describes your organization's current state. Choose one answer.", tr: 'Kuruluşunuzun mevcut durumunu en iyi tanımlayan seçeneği belirleyin. Bir yanıt seçin.' },
  q_opt_a:     { en: 'Yes — comprehensive policy with annual third-party audits', tr: 'Evet — yıllık bağımsız denetimli kapsamlı politika' },
  q_opt_b:     { en: 'Yes — internal policy reviewed annually', tr: 'Evet — yıllık gözden geçirilen iç politika' },
  q_opt_c:     { en: 'In development — being formalized this fiscal year', tr: 'Geliştirme aşamasında — bu mali yılda resmileştiriliyor' },
  q_opt_d:     { en: 'No formal policy in place', tr: 'Resmi bir politika yok' },
  q_pts:       { en: 'pts',  tr: 'puan' },
  q_uploads:   { en: 'Supporting documents · optional', tr: 'Destekleyici belgeler · isteğe bağlı' },
  q_uploads_d: { en: 'Attach your D&I policy, training materials, or audit reports to strengthen your answer.', tr: 'Yanıtınızı güçlendirmek için Çeşitlilik politikanızı, eğitim materyallerini veya denetim raporlarını ekleyin.' },
  q_choose:    { en: 'Choose files',  tr: 'Dosya seç' },
  q_prev:      { en: '← Previous',   tr: '← Önceki' },
  q_next:      { en: 'Next question', tr: 'Sonraki soru' },

  /* Results */
  res_back:       { en: '← Back to overview', tr: '← Genel bakışa dön' },
  res_share:      { en: 'Share',              tr: 'Paylaş' },
  res_export:     { en: 'Export PDF',         tr: 'PDF olarak dışa aktar' },
  res_title:      { en: 'Sustainability Assessment 2025', tr: 'Sürdürülebilirlik Değerlendirmesi 2025' },
  res_framework:  { en: 'Framework',           tr: 'Çerçeve' },
  res_ind_env_1:  { en: 'Carbon footprint',    tr: 'Karbon ayak izi' },
  res_ind_env_2:  { en: 'Energy intensity',    tr: 'Enerji yoğunluğu' },
  res_ind_env_3:  { en: 'Waste diversion',     tr: 'Atık geri kazanımı' },
  res_ind_env_4:  { en: 'Water stewardship',   tr: 'Su yönetimi' },
  res_ind_soc_1:  { en: 'Diversity & inclusion', tr: 'Çeşitlilik ve kapsayıcılık' },
  res_ind_soc_2:  { en: 'Training hours',      tr: 'Eğitim saatleri' },
  res_ind_soc_3:  { en: 'Community impact',    tr: 'Toplumsal etki' },
  res_ind_soc_4:  { en: 'Health & safety',     tr: 'İş sağlığı ve güvenliği' },
  res_ind_gov_1:  { en: 'Board independence',  tr: 'Kurul bağımsızlığı' },
  res_ind_gov_2:  { en: 'Disclosure quality',  tr: 'Açıklama kalitesi' },
  res_ind_gov_3:  { en: 'Ethics program',      tr: 'Etik programı' },
  res_ind_gov_4:  { en: 'Stakeholder engagement', tr: 'Paydaş katılımı' },
  res_recs_eye:   { en: 'Prioritized recommendations', tr: 'Önceliklendirilmiş öneriler' },
  res_recs_sub:   { en: '5 actions · estimated +9 points', tr: '5 eylem · tahmini +9 puan' },
  res_p_high:     { en: 'High',   tr: 'Yüksek' },
  res_p_med:      { en: 'Medium', tr: 'Orta' },
  res_p_low:      { en: 'Low',    tr: 'Düşük' },
  res_r_1_t:      { en: 'Implement Scope 3 emissions tracking', tr: 'Kapsam 3 emisyon takibini uygulayın' },
  res_r_1_d:      { en: 'Establish supplier emissions reporting requirements. Currently the largest gap in your environmental score.', tr: 'Tedarikçi emisyon raporlama gerekliliklerini oluşturun. Şu anda çevresel puanınızdaki en büyük boşluk.' },
  res_r_2_t:      { en: 'Publish quarterly D&I metrics externally', tr: 'Üç aylık çeşitlilik metriklerini dışa açıklayın' },
  res_r_2_d:      { en: 'Internal tracking is strong; external disclosure would meaningfully raise governance score.', tr: 'İç takip güçlü; dışsal açıklama yönetişim puanını anlamlı şekilde yükseltir.' },
  res_r_3_t:      { en: 'Expand board independence ratio', tr: 'Yönetim kurulu bağımsızlık oranını artırın' },
  res_r_3_d:      { en: 'Add 1–2 independent directors to reach the 50%+ threshold most peers maintain.', tr: 'Sektör ortalamasındaki %50+ eşiğine ulaşmak için 1–2 bağımsız üye ekleyin.' },
  res_r_4_t:      { en: 'Formalize whistleblower program', tr: 'İhbar programını resmileştirin' },
  res_r_4_d:      { en: 'A documented anonymous reporting channel would close a key ethics indicator.', tr: 'Belgelenmiş anonim raporlama kanalı önemli bir etik göstergeyi kapatır.' },
  res_r_5_t:      { en: 'Set science-based emissions targets', tr: 'Bilim temelli emisyon hedefleri belirleyin' },
  res_r_5_d:      { en: 'Commit to SBTi-validated reduction pathway by next reporting cycle.', tr: 'Bir sonraki raporlama döngüsüne kadar SBTi onaylı azaltım yoluna bağlanın.' },

  /* Course detail */
  course_back:         { en: '← Back to Courses',           tr: '← Kurslara Dön' },
  course_not_found:    { en: 'Course not found.',            tr: 'Kurs bulunamadı.' },
  course_load_fail:    { en: 'Failed to load course.',       tr: 'Kurs yüklenemedi.' },
  course_complete_err: { en: 'Could not save progress. Please try again.', tr: 'İlerleme kaydedilemedi. Lütfen tekrar deneyin.' },
  course_progress:     { en: 'Progress',                     tr: 'İlerleme' },
  course_lessons_word: { en: 'lessons',                      tr: 'ders' },
  course_lessons_head: { en: 'Lessons',                      tr: 'Dersler' },
  course_no_lessons:   { en: 'No lessons have been added to this course yet.', tr: 'Bu kursa henüz ders eklenmedi.' },
  course_complete_msg: { en: 'Course complete!',             tr: 'Kurs tamamlandı!' },
  course_start:        { en: 'Start lesson',                 tr: 'Derse başla' },
  course_mark_done:    { en: 'Mark complete',                tr: 'Tamamlandı olarak işaretle' },
  course_completing:   { en: 'Saving…',                      tr: 'Kaydediliyor…' },
  course_completed_b:  { en: '✓ Completed',                  tr: '✓ Tamamlandı' },
  course_mins:         { en: 'min',                          tr: 'dk' },
  course_attachment:   { en: 'Attachment',                   tr: 'Ek dosya' },
  course_attachments:  { en: 'Attachments',                  tr: 'Ekler' },
  course_video:        { en: 'Watch video',                  tr: 'Videoyu izle' },
  course_remaining:    { en: 'lessons remaining',            tr: 'ders kaldı' },
  course_back_dash:    { en: 'Back to Dashboard',            tr: 'Panele Dön' },
  t_loading:           { en: 'Loading…',                     tr: 'Yükleniyor…' },

  /* Login extras */
  login_remember:      { en: 'Remember me',                  tr: 'Beni hatırla' },
  login_account_deleted: { en: 'Your account was deleted.', tr: 'Hesabınız silindi.' },

  // Page not found
  nf_title: { en: 'Page not found', tr: 'Sayfa bulunamadı' },
  nf_text:  { en: "The page you're looking for doesn't exist or has been moved.", tr: 'Aradığınız sayfa yok veya taşınmış.' },
  nf_home:  { en: 'Back to home', tr: 'Ana sayfaya dön' },
  login_session_ended: { en: 'Your session has ended. Please sign in again.', tr: 'Oturumunuz sona erdi. Lütfen tekrar giriş yapın.' },
  login_no_account:    { en: 'No account?',                  tr: 'Hesabınız yok mu?' },
  login_fail:          { en: 'Login failed. Please check your credentials.', tr: 'Giriş başarısız. Bilgilerinizi kontrol edin.' },
  login_submitting:    { en: 'Signing in…',                  tr: 'Giriş yapılıyor…' },
  t_or:                { en: 'or',                           tr: 'veya' },

  /* Dashboard extras */
  dash_cont_learn:     { en: 'Continue Learning',            tr: 'Öğrenmeye Devam Et' },
  dash_all_courses:    { en: 'All courses',                  tr: 'Tüm kurslar' },
  dash_coming_soon:    { en: '🔒 More courses coming soon — content being prepared.', tr: '🔒 Daha fazla kurs yakında eklenecek.' },
  dash_e_learning:     { en: 'E-Learning',                   tr: 'E-Öğrenim' },
  dash_sust_courses:   { en: 'Sustainability courses',       tr: 'Sürdürülebilirlik kursları' },
  dash_view_all:       { en: 'View All',                     tr: 'Tüm Kurslar' },

  /* About */
  about_eye:       { en: 'About sustindex',           tr: 'Sustindex hakkında' },
  about_title_1:   { en: "A platform built by people who'd been", tr: 'On yıl boyunca ESG hesap çizelgeleri' },
  about_title_2:   { en: 'filling out',                tr: 'doldurmuş insanlar tarafından' },
  about_title_3:   { en: 'ESG spreadsheets for a decade.', tr: 'kurulmuş bir platform.' },
  about_desc:      { en: "Sustindex is the ESG assessment platform from Academia Consulting. We've spent years guiding companies through their sustainability journeys — sustindex is the tool we wished we had.", tr: "Sustindex, Academia Danışmanlık'ın ESG değerlendirme platformudur. Yıllardır şirketleri sürdürülebilirlik yolculuklarında yönlendiriyoruz — sustindex, sahip olmak istediğimiz araçtı." },
  about_mission:   { en: 'Mission',   tr: 'Misyon' },
  about_mission_h: { en: 'Help every company measure, understand, and improve their sustainability performance.', tr: 'Her şirketin sürdürülebilirlik performansını ölçmesine, anlamasına ve iyileştirmesine yardımcı olmak.' },
  about_mission_d: { en: 'We provide comprehensive ESG assessments based on the GRI Standards and the TCFD recommendations — and we package them in a workflow that respects the time of the people doing the work.', tr: 'GRI Standartlarına ve TCFD tavsiyelerine dayalı kapsamlı ESG değerlendirmeleri sunuyoruz — ve bunları işi yapanların zamanına saygı duyan bir iş akışında paketliyoruz.' },
  about_offer:     { en: 'What we offer',              tr: 'Sunduklarımız' },
  about_o_1_t:     { en: 'GRI-Based ESG Assessment',    tr: 'GRI Tabanlı ESG Değerlendirmesi' },
  about_o_1_d:     { en: '63 criteria across Governance, Environmental, Social, and Economic dimensions — each scored with a 4-layer PDCA model for accurate maturity measurement.', tr: 'Yönetişim, Çevre, Sosyal ve Ekonomi boyutlarında 63 kriter — her biri doğru olgunluk ölçümü için 4 katmanlı PDCA modeliyle puanlanır.' },
  about_o_2_t:     { en: 'Sector-Specific Modules',      tr: 'Sektöre Özel Modüller' },
  about_o_2_d:     { en: '8 industry modules (Agriculture, Energy, Finance, Manufacturing, Construction, Healthcare, Tech, Retail) with tailored questions matching your sector risks.', tr: '8 sektör modülü (Tarım, Enerji, Finans, İmalat, İnşaat, Sağlık, Teknoloji, Perakende) — sektör risklerinize uygun sorularla.' },
  about_o_3_t:     { en: 'Smart Question Flow',          tr: 'Akıllı Soru Akışı' },
  about_o_3_d:     { en: 'Gate questions, conditional logic, and skip patterns ensure you only answer what is relevant — saving time without sacrificing accuracy.', tr: 'Gate soruları, koşullu mantık ve atlama kuralları yalnızca ilgili soruları yanıtlamanızı sağlar — doğruluktan ödün vermeden zamandan tasarruf.' },
  about_o_4_t:     { en: 'Actionable ESG Report',        tr: 'Eyleme Dönüştürülebilir ESG Raporu' },
  about_o_4_d:     { en: 'Instant scoring with E/S/G pillar breakdown, letter grade, and prioritized GRI-aligned recommendations to close your gaps.', tr: 'E/S/G sütun dağılımı, harf notu ve boşluklarınızı kapatmak için önceliklendirilmiş GRI uyumlu önerilerle anlık puanlama.' },
  about_contact:   { en: 'Contact',   tr: 'İletişim' },
  about_address:   { en: 'Address',   tr: 'Adres' },
  about_address_v: {
    en: 'Bilişim Vadisi — İstinye Üniversitesi\nAyazağa Mah. Kemerburgaz Cad.\nVadi İstanbul Park, 7A Blok No:7 B\nİç Kapı No:4, Sarıyer / İstanbul',
    tr: 'Bilişim Vadisi — İstinye Üniversitesi\nAyazağa Mah. Kemerburgaz Cad.\nVadi İstanbul Park, 7A Blok No:7 B\nİç Kapı No:4, Sarıyer / İstanbul',
  },
  about_phone:  { en: 'Phone',        tr: 'Telefon' },
  about_fax:    { en: 'Fax',          tr: 'Faks' },
  about_parent: { en: 'Parent company', tr: 'Ana şirket' },

  /* About page redesign (ab_*) — all facts reused from the existing About copy */
  ab_pill:     { en: 'About SustIndex', tr: 'SustIndex Hakkında' },
  ab_h1a:      { en: 'Sustainability assessment,', tr: 'Sürdürülebilirlik değerlendirmesi,' },
  ab_h1b:      { en: 'structured and measurable.', tr: 'yapılandırılmış ve ölçülebilir.' },
  ab_seal:     { en: 'by Academia Consulting', tr: 'Academia Danışmanlık' },
  ab_m1:       { en: 'Measure', tr: 'Ölçün' },
  ab_m2:       { en: 'Understand', tr: 'Anlayın' },
  ab_m3:       { en: 'Improve', tr: 'İyileştirin' },
  ab_s_intro:  { en: 'Introduction', tr: 'Giriş' },
  ab_story:    { en: 'Our story', tr: 'Hikayemiz' },
  ab_mission_s:{ en: 'Our mission', tr: 'Misyonumuz' },
  ab_std:      { en: 'Built on international standards', tr: 'Uluslararası standartlara dayalı' },
  ab_do:       { en: 'What we do', tr: 'Neler yapıyoruz' },
  ab_do_h:     { en: 'Four capabilities, one structured workflow.', tr: 'Dört yetkinlik, tek bir yapılandırılmış iş akışı.' },
  ab_app:      { en: 'Our approach', tr: 'Yaklaşımımız' },
  ab_app_h:    { en: 'From questionnaire to structured report.', tr: 'Anketten yapılandırılmış rapora.' },
  ab_ph1:      { en: 'Answer', tr: 'Yanıtlayın' },
  ab_ph2:      { en: 'Understand', tr: 'Anlayın' },
  ab_ph3:      { en: 'Act', tr: 'Harekete geçin' },
  ab_val:      { en: 'Our values', tr: 'Değerlerimiz' },
  ab_val_h:    { en: 'The principles behind SustIndex.', tr: "SustIndex'in ardındaki ilkeler." },
  ab_v1_t:     { en: 'Grounded in standards', tr: 'Standartlara dayalı' },
  ab_v1_d:     { en: 'Assessments are based on the GRI Standards and the TCFD recommendations.', tr: 'Değerlendirmeler GRI Standartlarına ve TCFD tavsiyelerine dayanır.' },
  ab_v2_t:     { en: 'Respectful of your time', tr: 'Zamanınıza saygılı' },
  ab_v2_d:     { en: 'A workflow that respects the time of the people doing the work, asking only the questions that are relevant.', tr: 'İşi yapanların zamanına saygı duyan bir iş akışı; yalnızca ilgili sorular sorulur.' },
  ab_v3_t:     { en: 'Clear and measurable', tr: 'Açık ve ölçülebilir' },
  ab_v3_d:     { en: 'Instant scoring with an E/S/G breakdown and a letter grade, so performance is easy to understand.', tr: 'E/S/G dağılımı ve harf notuyla anlık puanlama; performansı anlamak kolaylaşır.' },
  ab_v4_t:     { en: 'Built to act on', tr: 'Eyleme dönük' },
  ab_v4_d:     { en: 'Prioritized, GRI-aligned recommendations to close your gaps.', tr: 'Boşlukları kapatmak için önceliklendirilmiş, GRI uyumlu öneriler.' },
  ab_visit:    { en: 'Visit Academia Consulting', tr: "Academia Danışmanlık'ı ziyaret edin" },

  /* Profile */
  // Fix R4-L-04: client-side email validation message
  profile_email_invalid: {
    en: 'Please enter a valid email address.',
    tr: 'Lütfen geçerli bir e-posta adresi girin.',
  },

  /* ── Forgot Password (R13-02) ────────────────────────────────────────────── */
  fp_back_login:    { en: '← Back to Login',          tr: '← Girişe Dön' },
  fp_eyebrow:       { en: 'Password Reset',            tr: 'Şifre Sıfırlama' },
  fp_title:         { en: 'Forgot your password?',     tr: 'Şifrenizi mi unuttunuz?' },
  fp_desc:          {
    en: "Enter the email address associated with your account and we'll send you a reset link.",
    tr: 'Hesabınızla ilişkili e-posta adresini girin; size sıfırlama bağlantısı gönderelim.',
  },
  fp_email_label:   { en: 'Email Address',             tr: 'E-posta Adresi' },
  fp_sending:       { en: 'Sending…',                  tr: 'Gönderiliyor…' },
  fp_submit:        { en: 'Send Reset Link',            tr: 'Sıfırlama Bağlantısı Gönder' },
  fp_sent_title:    { en: '✓  Link sent',              tr: '✓  Bağlantı gönderildi' },
  // {email} is replaced at runtime via t('fp_sent_body', { email }) — see R13-05.
  fp_sent_body:     {
    en: 'A reset link was sent to {email} (if an account exists). Check your inbox — it may take a minute.',
    tr: '{email} adresine bir sıfırlama bağlantısı gönderildi (hesap mevcutsa). Gelen kutunuzu kontrol edin.',
  },
  fp_spam_hint:     {
    en: "If it doesn't arrive, check your spam folder or try again.",
    tr: 'E-posta gelmezse spam klasörünü kontrol edin veya tekrar deneyin.',
  },
  fp_try_different: { en: 'Try a Different Email',     tr: 'Farklı E-posta ile Tekrar Dene' },
  fp_return_login:  { en: 'Return to login',           tr: 'Girişe geri dön' },
  fp_err_required:  { en: 'Email address is required.', tr: 'E-posta adresi gereklidir.' },
  fp_err_generic:   {
    en: 'Something went wrong. Please try again.',
    tr: 'Bir hata oluştu. Lütfen tekrar deneyin.',
  },
  fp_err_throttle:  {
    en: 'Too many requests. Please try again in an hour.',
    tr: 'Çok fazla istek gönderildi. Lütfen bir saat sonra tekrar deneyin.',
  },
  fp_err_unavailable: {
    en: 'We cannot send password-reset e-mails at the moment. Please write to info@sustindex.com and we will help you.',
    tr: 'Şu anda şifre sıfırlama e-postası gönderemiyoruz. Lütfen info@sustindex.com adresine yazın, size yardımcı olalım.',
  },

  /* ── Reset Password (R13-03) ─────────────────────────────────────────────── */
  rp_title:         { en: 'Set a new password',        tr: 'Yeni şifre belirleyin' },
  rp_invalid_title: { en: 'Invalid Link',              tr: 'Geçersiz Bağlantı' },
  rp_invalid_body:  {
    en: 'This password-reset link is invalid or has expired. Please request a new one.',
    tr: 'Bu sıfırlama bağlantısı geçersiz veya süresi dolmuş. Lütfen yeni bir bağlantı isteyin.',
  },
  rp_req_new_link:  { en: 'Request New Link',          tr: 'Yeni Bağlantı İste' },
  rp_success_title: { en: '✓  Password changed successfully', tr: '✓  Şifre başarıyla değiştirildi' },
  rp_success_body:  {
    en: 'Redirecting you to login in 3 seconds…',
    tr: '3 saniye içinde giriş sayfasına yönlendirileceksiniz…',
  },
  rp_desc:          {
    en: 'Set a new password for your account. It must be at least 8 characters.',
    tr: 'Hesabınız için yeni bir şifre belirleyin. Şifreniz en az 8 karakter olmalıdır.',
  },
  rp_pw1_label:     { en: 'New Password',              tr: 'Yeni Şifre' },
  rp_pw2_label:     { en: 'Confirm New Password',      tr: 'Şifreyi Onayla' },
  rp_saving:        { en: 'Saving…',                   tr: 'Kaydediliyor…' },
  rp_submit:        { en: 'Update Password',           tr: 'Şifreyi Güncelle' },
  rp_err_short:     {
    en: 'Password must be at least 8 characters.',
    tr: 'Şifre en az 8 karakter olmalıdır.',
  },
  rp_err_expired:   {
    en: 'Reset link is invalid or has expired.',
    tr: 'Bağlantı geçersiz veya süresi dolmuş.',
  },

  /* ── Legacy landing-page keys (CO-1: migrated from lib/language.tsx) ───── */
  /* Nav */
  'nav.features':     { en: 'Features',        tr: 'Özellikler' },
  'nav.methodology':  { en: 'Methodology',      tr: 'Metodoloji' },
  'nav.dashboard':    { en: 'Dashboard',         tr: 'Kontrol Paneli' },
  'nav.surveys':      { en: 'Surveys',           tr: 'Anketler' },
  'nav.about':        { en: 'About',             tr: 'Hakkımızda' },
  'nav.signin':       { en: 'Sign In',           tr: 'Giriş Yap' },
  'nav.getstarted':   { en: 'Get Started',       tr: 'Başlayın' },
  'nav.logout':       { en: 'Logout',            tr: 'Çıkış Yap' },
  'nav.history':      { en: 'History',           tr: 'Geçmiş' },
  'nav.profile':      { en: 'Profile',           tr: 'Profil' },

  /* Hero */
  'hero.badge':              { en: 'ESG Assessment Platform',    tr: 'ESG Değerlendirme Platformu' },
  'hero.title1':             { en: 'Transform Your',             tr: 'Sürdürülebilirlik' },
  'hero.title2':             { en: 'Sustainability',             tr: 'Yolculuğunuzu' },
  'hero.description': {
    en: 'Comprehensive ESG assessment with AI-powered insights, real-time scoring, and actionable recommendations for a sustainable future.',
    tr: 'Yapay zeka destekli içgörüler, gerçek zamanlı puanlama ve sürdürülebilir bir gelecek için eyleme dönüştürülebilir önerilerle kapsamlı ESG değerlendirmesi.',
  },
  'hero.getstarted':         { en: 'Get Started',                tr: 'Başlayın' },
  'hero.signin':             { en: 'Sign In',                    tr: 'Giriş Yap' },
  'hero.stats.companies':    { en: 'Companies',                  tr: 'Şirket' },
  'hero.stats.accuracy':     { en: 'Accuracy',                   tr: 'Doğruluk' },
  'hero.stats.criteria':     { en: 'Criteria',                   tr: 'Kriter' },

  /* Features */
  'features.badge':               { en: 'Platform Features',           tr: 'Platform Özellikleri' },
  'features.title1':              { en: 'Everything You Need for',      tr: 'ESG Mükemmelliği İçin' },
  'features.title2':              { en: 'ESG Excellence',               tr: 'İhtiyacınız Olan Her Şey' },
  'features.description': {
    en: "Comprehensive tools and insights to measure, improve, and showcase your organization's sustainability performance.",
    tr: 'Kuruluşunuzun sürdürülebilirlik performansını ölçmek, geliştirmek ve sergilemek için kapsamlı araçlar ve içgörüler.',
  },
  'features.analytics.title':     { en: 'Real-Time Analytics',          tr: 'Gerçek Zamanlı Analitik' },
  'features.analytics.desc': {
    en: 'Live ESG scoring with instant feedback and detailed breakdowns across all sustainability dimensions.',
    tr: 'Tüm sürdürülebilirlik boyutlarında anında geri bildirim ve ayrıntılı dökümlerle canlı ESG puanlaması.',
  },
  'features.reports.title':       { en: 'Professional Reports',         tr: 'Profesyonel Raporlar' },
  'features.reports.desc': {
    en: 'Executive-ready PDF reports with benchmarking, trends analysis, and actionable recommendations.',
    tr: 'Kıyaslama, trend analizi ve eyleme dönüştürülebilir önerilerle yönetici düzeyinde PDF raporları.',
  },
  'features.standards.title':     { en: 'ISO Standards',                tr: 'ISO Standartları' },
  'features.standards.desc': {
    en: 'Assessment framework aligned with international sustainability standards and best practices.',
    tr: 'Uluslararası sürdürülebilirlik standartları ve en iyi uygulamalarla uyumlu değerlendirme çerçevesi.',
  },
  'features.insights.title':      { en: 'AI Insights',                  tr: 'Yapay Zeka İçgörüleri' },
  'features.insights.desc': {
    en: 'Smart recommendations powered by machine learning to accelerate your sustainability journey.',
    tr: 'Sürdürülebilirlik yolculuğunuzu hızlandırmak için makine öğrenimi destekli akıllı öneriler.',
  },
  'features.tracking.title':      { en: 'Progress Tracking',            tr: 'İlerleme Takibi' },
  'features.tracking.desc': {
    en: 'Monitor your sustainability improvements over time with historical data and trend analysis.',
    tr: 'Geçmiş veriler ve trend analiziyle sürdürülebilirlik iyileştirmelerinizi zaman içinde izleyin.',
  },
  'features.collaboration.title': { en: 'Team Collaboration',           tr: 'Ekip İşbirliği' },
  'features.collaboration.desc': {
    en: 'Multi-user access with role-based permissions for seamless team collaboration.',
    tr: 'Sorunsuz ekip işbirliği için rol tabanlı izinlerle çok kullanıcılı erişim.',
  },
  'features.cta.title':           { en: 'Ready to get started?',        tr: 'Başlamaya hazır mısınız?' },
  'features.cta.desc': {
    en: 'Join hundreds of companies improving their sustainability.',
    tr: 'Sürdürülebilirliklerini geliştiren yüzlerce şirkete katılın.',
  },
  'features.cta.button':          { en: 'Start Free Trial',             tr: 'Ücretsiz Denemeye Başla' },

  /* Methodology */
  'methodology.badge':         { en: 'Our Methodology',           tr: 'Metodolojimiz' },
  'methodology.title1':        { en: 'How We Measure',            tr: 'Etkilerinizi Nasıl' },
  'methodology.title2':        { en: 'Your Impact',               tr: 'Ölçüyoruz' },
  'methodology.description': {
    en: 'Our comprehensive ESG assessment framework is built on international standards and industry best practices.',
    tr: 'Kapsamlı ESG değerlendirme çerçevemiz, uluslararası standartlar ve sektör en iyi uygulamaları üzerine inşa edilmiştir.',
  },
  'methodology.env.title':     { en: 'Environmental',             tr: 'Çevresel' },
  'methodology.env.desc': {
    en: 'Carbon emissions, energy efficiency, waste management, water conservation, and biodiversity protection.',
    tr: 'Karbon emisyonları, enerji verimliliği, atık yönetimi, su tasarrufu ve biyoçeşitlilik koruması.',
  },
  'methodology.social.title':  { en: 'Social',                    tr: 'Sosyal' },
  'methodology.social.desc': {
    en: 'Employee welfare, diversity & inclusion, community engagement, health & safety, and human rights.',
    tr: 'Çalışan refahı, çeşitlilik ve kapsayıcılık, toplum katılımı, sağlık ve güvenlik ve insan hakları.',
  },
  'methodology.gov.title':     { en: 'Governance',                tr: 'Yönetişim' },
  'methodology.gov.desc': {
    en: 'Board independence, transparency, ethics programs, anti-corruption, and stakeholder engagement.',
    tr: 'Yönetim kurulu bağımsızlığı, şeffaflık, etik programları, yolsuzlukla mücadele ve paydaş katılımı.',
  },
  'methodology.cta.title': {
    en: 'Ready to Start Your Sustainability Journey?',
    tr: 'Sürdürülebilirlik Yolculuğunuza Başlamaya Hazır mısınız?',
  },
  'methodology.cta.desc': {
    en: "Join leading organizations in measuring and improving their ESG performance.",
    tr: 'ESG performanslarını ölçen ve geliştiren önde gelen kuruluşlara katılın.',
  },
  'methodology.cta.start':     { en: 'Start Free Assessment',     tr: 'Ücretsiz Değerlendirmeye Başla' },
  'methodology.cta.signin':    { en: 'Sign In',                   tr: 'Giriş Yap' },

  /* Stats */
  'stats.companies':    { en: 'Companies Assessed',    tr: 'Değerlendirilen Şirket' },
  'stats.questions':    { en: 'ESG Questions',          tr: 'ESG Sorusu' },
  'stats.pillars':      { en: 'Core Pillars',           tr: 'Temel Sütun' },
  'stats.satisfaction': { en: 'Satisfaction Rate',      tr: 'Memnuniyet Oranı' },

  /* Footer */
  'footer.description': {
    en: 'Empowering organizations to measure, improve, and showcase their sustainability performance.',
    tr: 'Kuruluşların sürdürülebilirlik performanslarını ölçmelerine, geliştirmelerine ve sergilemelerine güç veriyoruz.',
  },
  'footer.platform':      { en: 'Platform',              tr: 'Platform' },
  'footer.about':         { en: 'About Us',              tr: 'Hakkımızda' },
  'footer.features':      { en: 'Features',              tr: 'Özellikler' },
  'footer.methodology':   { en: 'Methodology',           tr: 'Metodoloji' },
  'footer.assessments':   { en: 'Assessments',           tr: 'Değerlendirmeler' },
  'footer.resources':     { en: 'Resources',             tr: 'Kaynaklar' },
  'footer.documentation': { en: 'Documentation',         tr: 'Dokümantasyon' },
  'footer.api':           { en: 'API Reference',         tr: 'API Referansı' },
  'footer.support':       { en: 'Support',               tr: 'Destek' },
  'footer.blog':          { en: 'Blog',                  tr: 'Blog' },
  'footer.getstarted':    { en: 'Get Started',           tr: 'Başlayın' },
  'footer.signup':        { en: 'Sign Up',               tr: 'Kayıt Ol' },
  'footer.signin':        { en: 'Sign In',               tr: 'Giriş Yap' },
  'footer.pricing':       { en: 'Pricing',               tr: 'Fiyatlandırma' },
  'footer.contact':       { en: 'Contact',               tr: 'İletişim' },
  'footer.rights':        { en: 'All rights reserved.',  tr: 'Tüm hakları saklıdır.' },
  'footer.privacy':       { en: 'Privacy Policy',        tr: 'Gizlilik Politikası' },
  'footer.terms':         { en: 'Terms of Service',      tr: 'Hizmet Şartları' },
  'footer.cookies':       { en: 'Cookie Policy',         tr: 'Çerez Politikası' },

  /* ── History page (R13-04) ───────────────────────────────────────────────── */
  hist_load_error:       {
    en: 'Failed to load history. Please refresh the page.',
    tr: 'Geçmiş yüklenemedi. Lütfen sayfayı yenileyin.',
  },
  hist_title_1:          { en: 'Assessment',           tr: 'Değerlendirme' },
  hist_title_2:          { en: 'History',              tr: 'Geçmişi' },
  hist_desc:             {
    en: 'View all your sustainability assessments and results.',
    tr: 'Tüm sürdürülebilirlik değerlendirmelerinizi görüntüleyin.',
  },
  hist_stat_total:       { en: 'Total',                tr: 'Toplam' },
  hist_stat_completed:   { en: 'Completed',            tr: 'Tamamlanan' },
  hist_stat_in_progress: { en: 'In Progress',          tr: 'Devam Eden' },
  hist_stat_avg:         { en: 'Avg Score',            tr: 'Ort. Skor' },
  hist_filter_completed: { en: 'Completed',            tr: 'Tamamlanan' },
  hist_filter_progress:  { en: 'In Progress',          tr: 'Devam Eden' },
  hist_empty_all:        { en: 'No assessments yet.',  tr: 'Henüz değerlendirme yok.' },
  hist_empty_completed:  {
    en: 'No completed assessments found.',
    tr: 'Tamamlanan değerlendirme bulunamadı.',
  },
  hist_empty_progress:   {
    en: 'No in-progress assessments found.',
    tr: 'Devam eden değerlendirme bulunamadı.',
  },
  hist_new_assessment:   { en: 'Start New Assessment', tr: 'Yeni Değerlendirme Başlat' },
  hist_status_done:      { en: 'Completed',            tr: 'Tamamlandı' },
  hist_status_ongoing:   { en: 'In Progress',          tr: 'Devam Ediyor' },
  hist_status_replaced:  { en: 'Replaced',             tr: 'Yenilendi' },
  hist_open:             { en: 'Open',                 tr: 'Aç' },
  hist_started:          { en: 'Started:',             tr: 'Başl:' },
  hist_finished:         { en: 'Finished:',            tr: 'Bitiş:' },
  hist_view_results:     { en: 'View Results',         tr: 'Sonuçlar' },
  hist_delete:           { en: 'Delete',               tr: 'Sil' },
  hist_delete_title:     { en: 'Delete this assessment?', tr: 'Bu değerlendirme silinsin mi?' },
  hist_delete_text:      {
    en: 'Its answers, notes, uploaded documents and score are deleted permanently. This cannot be undone.',
    tr: 'Yanıtları, notları, yüklenen belgeleri ve puanı kalıcı olarak silinir. Bu işlem geri alınamaz.',
  },
  hist_delete_reports:   {
    en: 'It will no longer appear in your reports or in the cycle comparison.',
    tr: 'Raporlarınızda ve dönem karşılaştırmasında artık yer almaz.',
  },
  hist_delete_tasks:     { en: 'Tasks in your action plan stay.', tr: 'Eylem planınızdaki görevler kalır.' },
  hist_deleted:          { en: 'The assessment was deleted.', tr: 'Değerlendirme silindi.' },
};

/* ============================================================
   Context + Provider + Hook
   ============================================================ */
interface LangContextType {
  lang: 'en' | 'tr';
  setLang: (l: 'en' | 'tr') => void;
  // Fix R13-05: optional `vars` map enables runtime variable substitution,
  // e.g. t('fp_sent_body', { email: 'user@example.com' }) → replaces {email}.
  t: (key: string, vars?: Record<string, string>) => string;
}

const LangCtx = createContext<LangContextType>({
  lang: 'en',
  setLang: () => {},
  t: (k) => k,
});

function replaceAddress(lang: 'en' | 'tr') {
  const { pathname, search, hash } = window.location;
  window.history.replaceState(null, '', addressIn(lang, pathname + search + hash));
}

export function LangProvider({ children }: { children: React.ReactNode }) {
  // The server knows only the address: Turkish under /tr, English elsewhere. The first render in the browser must be
  // the same; after it comes the language the user chose, or else the one of the browser (lib/site-paths.ts).
  const path = usePathname() ?? '';
  const [lang, setLangState] = useState<'en' | 'tr'>(isTurkishAddress(path) ? 'tr' : 'en');
  const latest = useRef<'en' | 'tr' | null>(null);   // null until the first effect

  useEffect(() => {
    latest.current = isTurkishAddress(path) ? 'tr' : latest.current ?? currentLang();
    setLangState(latest.current);
  }, [path]);

  // A page with an address in both languages shows the one that belongs to its language. Next.js keeps the page as
  // it is when only the address is replaced, so nothing is loaded again.
  useEffect(() => {
    if (lang === 'tr' && hasTwoLanguages(path) && !isTurkishAddress(path)) replaceAddress('tr');
  }, [lang, path]);

  const setLang = useCallback((l: 'en' | 'tr') => {
    latest.current = l;
    setLangState(l);
    rememberLang(l);
    if (l === 'en' && isTurkishAddress(window.location.pathname)) replaceAddress('en');
  }, []);

  const t = useCallback((key: string, vars?: Record<string, string>): string => {
    const entry = TRANSLATIONS[key];
    if (!entry) return key;
    let raw = entry[lang] || entry.en || key;
    // Fix L-05: replace {year} at call time so foot_copy is always the current
    // calendar year, not the year the module was first loaded.
    if (raw.includes('{year}')) raw = raw.replace('{year}', String(new Date().getFullYear()));
    // Fix R13-05: replace arbitrary {name} placeholders with caller-supplied vars.
    // e.g. t('fp_sent_body', { email: 'a@b.com' }) → expands {email} in the string.
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        raw = raw.split(`{${k}}`).join(v);
      }
    }
    return raw;
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export function useLang() { return useContext(LangCtx); }
