/**
 * HairiHosting - Subdomain Static Hosting Platform
 * Script: English copy & Interactive FAQ Accordion
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. FAQ Accordion Logic
  const faqItems = document.querySelectorAll('.faq-item');
  faqItems.forEach(item => {
    const questionBtn = item.querySelector('.faq-question');
    if (questionBtn) {
      questionBtn.addEventListener('click', () => {
        const isActive = item.classList.contains('active');
        // Close all
        faqItems.forEach(i => i.classList.remove('active'));
        // Toggle current
        if (!isActive) {
          item.classList.add('active');
        }
      });
    }
  });

  // 2. Bilingual Dictionary for Subdomain Hosting Platform
  const currentLang = 'en'; // site is English only

  const translations = {
    en: {
      promoText: '⚡ DEPLOY YOUR HTML SITE TO SUBDOMAIN IN SECONDS. ZERO COMPLEX SETUP.',
      promoLink: 'GET STARTED FREE',
      navFeatures: 'Features',
      navHowItWorks: 'How It Works',
      navCli: 'CLI Tool',
      navFaq: 'FAQ',
      navSignIn: 'Sign In',
      navGetStarted: 'Join / Redeem',
      heroBadge: 'Instant Subdomain Hosting',
      heroTitle: 'Deploy Static Websites To <span class="highlight">Your Subdomain</span> In Seconds!',
      heroSub: 'Host HTML, CSS, JavaScript, and assets instantly on your own <strong>yoursite.hairiamri.buzz</strong> subdomain. Deploy through our interactive web editor or directly from your terminal using our fast CLI tool.',
      heroBtnGetStarted: 'Deploy Your First Site',
      heroBtnDocs: 'View CLI Documentation',
      metric1Num: '< 2s',
      metric1Title: 'Deploy Speed',
      metric1Desc: 'Instant global propagation',
      metric2Num: 'Cloudflare',
      metric2Title: 'Edge Network',
      metric2Desc: 'Ultra low-latency delivery',
      metric3Num: '100% Free',
      metric3Title: 'SSL HTTPS',
      metric3Desc: 'Auto-provisioned on every site',
      metric4Num: '2 Ways',
      metric4Title: 'Web & CLI',
      metric4Desc: 'Deploy in browser or terminal',
      feat1Badge: 'Subdomain Freedom',
      feat1Title: 'Your Own Clean Subdomain <span class="highlight">*.hairiamri.buzz</span>',
      feat1Sub: 'Pick any available subdomain name for your projects. Perfect for portfolios, student class projects, client landing pages, documentation, and web experiments.',
      feat1Point1: 'Instant subdomain creation (e.g. <code>danial.hairiamri.buzz</code>)',
      feat1Point2: 'Automatic SSL certificate (HTTPS) active out-of-the-box',
      feat1Point3: 'Sub-50ms loading times served from global edge nodes',
      feat1Point4: 'Built-in visitor analytics & pageview statistics',
      feat1Btn: 'Open Dashboard',
      feat2Badge: 'Browser Dashboard',
      feat2Title: 'Code In Browser or <span class="highlight">Upload A ZIP File</span>',
      feat2Sub: 'No CLI? No problem! The HairiHosting Dashboard gives you a complete web-based IDE with real-time preview, asset manager, and 1-click ZIP extraction.',
      feat2Point1: '<strong>Built-in Tab Editor:</strong> Edit HTML, CSS, and JS with syntax highlighting',
      feat2Point2: '<strong>Drag & Drop ZIP Upload:</strong> Automatically unpacks your HTML & image assets',
      feat2Point3: '<strong>Export Site:</strong> Download your entire project as a ZIP anytime',
      feat2Point4: '<strong>Live Switch:</strong> Toggle between Draft and LIVE status with one click',
      feat2Btn: 'Launch Web Editor',
      cliBadge: 'Developer Tooling',
      cliTitle: 'Deploy From Terminal with <span class="highlight">hh-cli-deploy</span>',
      cliSub: 'Built for developers, students, and power users. Works on Termux (Android phone), macOS, Linux, and Windows PowerShell. Deploy in just one command: <span class="code-badge">hh deploy</span>.',
      cliPoint1: '<code>hh login &lt;key&gt;</code> — authenticate with your dashboard API key',
      cliPoint2: '<code>hh deploy ./dist</code> — deploys local folder directly to your subdomain',
      cliPoint3: '<code>hh list</code> & <code>hh whoami</code> — inspect deployments and active account',
      cliPoint4: 'Perfect for GitHub Actions, GitLab CI, and automated build scripts',
      cliBtnDocs: 'Read Full CLI Documentation →',
      stepsBadge: 'Simple 3-Step Flow',
      stepsTitle: 'How Subdomain Hosting Works',
      stepsSub: 'Getting your static website online has never been this straightforward.',
      step1Title: 'Create or Redeem Account',
      step1Desc: 'Sign in or redeem your class access token on the redeem page to unlock your subdomain quota.',
      step2Title: 'Pick Subdomain Name',
      step2Desc: 'Choose a unique subdomain like <code>myportfolio.hairiamri.buzz</code> and create your site slot.',
      step3Title: 'Deploy & Share',
      step3Desc: 'Upload your files in the dashboard or run <code>hh deploy</code> from your terminal. Your site is live worldwide instantly!',
      reviewsBadge: 'Community Feedback',
      reviewsTitle: 'Built for Builders & Creators',
      reviewsSub: 'See why creators and developers love using HairiHosting for rapid web deployment.',
      faqBadge: 'Common Questions',
      faqTitle: 'Frequently Asked Questions',
      faqQ1: 'What kind of websites can I host on HairiHosting?',
      faqA1: 'HairiHosting hosts static websites composed of HTML, CSS, client-side JavaScript, and media assets (images, fonts, SVGs). It is ideal for personal portfolios, landing pages, documentation, and Single-Page Applications (SPAs).',
      faqQ2: 'What is my website address format?',
      faqA2: 'Your website is served directly on your chosen subdomain: <code>https://yourname.hairiamri.buzz</code>. SSL certificate is automatically generated and managed for you.',
      faqQ3: 'Can I deploy using the CLI from Termux on Android?',
      faqA3: 'Yes! Install Node.js in Termux (<code>pkg install nodejs</code>), run <code>npm install -g hh-cli-deploy</code>, log in with your API key, and you can deploy straight from your phone or tablet.',
      faqQ4: 'How do I upload a whole folder of files?',
      faqA4: 'You can either compress your folder into a <code>.zip</code> file and click "Upload ZIP" in the dashboard editor, or run <code>hh deploy ./folder</code> from your terminal.',
      faqQ5: 'How do I get an account or token?',
      faqA5: 'You can sign in with your email credentials, request an invite token from the administrator, or use the Redeem page if you have a class access code.',
      ctaBadge: 'Ready to Host?',
      ctaTitle: 'Start Deploying To Your Subdomain Today',
      ctaSub: 'Join hundreds of users hosting fast, secured static sites on HairiHosting.',
      ctaBtnRedeem: 'Redeem Access Code',
      ctaBtnLogin: 'Sign In to Dashboard'
    }
  };

  function applyLanguage(lang) {
    const dict = translations[lang] || translations.en;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) {
        el.innerHTML = dict[key];
      }
    });

  }


  // Initial apply
  applyLanguage(currentLang);
});
