/**
 * The recommended WhatsApp set for every website (MyPropertyFact, Ritz Media World, Contenaissance, Creative Thinks
 * Media). {brand} is the website name, {project} the project or service the lead asked about and {page_link} the page
 * they enquired on, so one AiSensy template works for many websites.
 *
 * New leads: MyPropertyFact gets the project's image (read from its page) and the project link; the other websites
 * get the page link. Later steps use one template for all websites.
 *
 * `body` is the exact text to submit in AiSensy (Utility category); `params` fill {{1}}, {{2}}… in that order.
 * Site visits are arranged only by the salesperson, so the visit template has no automatic rule.
 */
const AGENCIES = ['RMW', 'CT', 'CTMPL'];

export const RECOMMENDED_TEMPLATES = [
  {
    key: 'mpf_welcome_image', label: 'Welcome: MPF with project image', campaignName: 'mpf_welcome_image',
    header: 'IMAGE (sample: any project photo)', mediaUrl: '{project_image}',
    body: 'Hi {{1}}, thank you for your enquiry about {{2}} on MyPropertyFact. Our property advisor will call you shortly. View the project: {{3}}',
    params: ['{first_name}', '{project}', '{page_link}'],
    rules: [{ trigger: 'NEW_LEAD', websites: ['MPF'] }],
  },
  {
    key: 'crm_welcome_link', label: 'Welcome: with page link', campaignName: 'crm_welcome_link',
    body: 'Hi {{1}}, thank you for your enquiry with {{2}} about {{3}}. Our team will contact you shortly. Know more: {{4}}',
    params: ['{first_name}', '{brand}', '{project}', '{page_link}'],
    rules: [{ trigger: 'NEW_LEAD', websites: AGENCIES }],
  },
  {
    key: 'crm_ai_call_missed', label: 'AI call missed', campaignName: 'crm_ai_call_missed',
    body: "Hi {{1}}, this is {{2}}. We tried calling you about {{3}} but couldn't reach you. When would be a good time to talk?",
    buttons: ['Call me now', 'Call me later', 'Not interested'],
    params: ['{first_name}', '{brand}', '{project}'],
    rules: [{ trigger: 'AI_CALL_NOT_REACHED', websites: ['*'] }],
  },
  {
    key: 'crm_contacted', label: 'Contacted: advisor introduction', campaignName: 'crm_contacted',
    body: 'Hi {{1}}, this is {{2}} from {{3}}. Thank you for your time on the call. Save my number {{4}} and message me anytime about {{5}}.',
    params: ['{first_name}', '{advisor_name}', '{brand}', '{advisor_phone}', '{project}'],
    rules: [{ trigger: 'CONTACTED', websites: ['*'] }],
  },
  {
    key: 'crm_interested', label: 'Interested', campaignName: 'crm_interested',
    body: 'Hi {{1}}, thank you for your interest in {{2}}. {{3}} from {{4}} will call you shortly with complete details.',
    params: ['{first_name}', '{project}', '{advisor_name}', '{brand}'],
    rules: [{ trigger: 'INTERESTED', websites: ['*'] }],
  },
  {
    key: 'crm_visit_confirm', label: 'Visit / meeting confirmed (send by hand)', campaignName: 'crm_visit_confirm',
    body: 'Hi {{1}}, thank you for confirming. {{2}} from {{3}} will coordinate the date and time with you. Contact: {{4}}.',
    params: ['{first_name}', '{advisor_name}', '{brand}', '{advisor_phone}'],
    rules: [],
  },
  {
    key: 'crm_converted', label: 'Converted: thank you', campaignName: 'crm_converted',
    body: 'Hi {{1}}, congratulations and thank you for choosing {{2}}! {{3}} will guide you through the next steps. Contact: {{4}}.',
    params: ['{first_name}', '{brand}', '{advisor_name}', '{advisor_phone}'],
    rules: [{ trigger: 'CONVERTED', websites: ['*'] }],
  },
];

/**
 * Add the recommended templates and rules to a settings form, skipping templates whose AiSensy campaign name is
 * already there, rules that already exist, unknown triggers and websites the CRM does not have.
 */
export function withRecommended(form, { statusCodes, aiCallCodes, websiteCodes }) {
  const triggers = new Set(['NEW_LEAD', ...statusCodes, ...aiCallCodes]);
  const sites = new Set(['*', ...websiteCodes]);
  const haveName = new Map(form.campaigns.map((c) => [c.campaignName.trim().toLowerCase(), c.key]));
  const campaigns = [...form.campaigns];
  const rules = [...form.rules];
  let addedTemplates = 0; let addedRules = 0;
  for (const t of RECOMMENDED_TEMPLATES) {
    let key = haveName.get(t.campaignName);
    if (!key) {
      key = campaigns.some((c) => c.key === t.key) ? `${t.key}_${Date.now().toString(36)}` : t.key;
      campaigns.push({
        key, label: t.label, campaignName: t.campaignName, paramsText: t.params.join('\n'),
        mediaUrl: t.mediaUrl || '', mediaFilename: t.mediaUrl ? 'project.jpg' : '', mediaFallbackUrl: '',
      });
      addedTemplates += 1;
    }
    for (const r of t.rules) {
      if (!triggers.has(r.trigger)) continue;
      for (const website of r.websites) {
        if (!sites.has(website) || rules.some((x) => x.trigger === r.trigger && x.website === website && x.campaignKey === key)) continue;
        rules.push({ trigger: r.trigger, website, campaignKey: key, delayMinutes: 0 });
        addedRules += 1;
      }
    }
  }
  return { form: { ...form, campaigns, rules }, addedTemplates, addedRules };
}
