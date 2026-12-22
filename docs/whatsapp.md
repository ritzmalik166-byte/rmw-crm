# WhatsApp through AiSensy: setup guide

The CRM sends approved WhatsApp templates to leads through the company's AiSensy account. The CRM decides
**who** gets **which** template and **when**; AiSensy delivers it and bills for it.

- **Automatic:** a welcome message when a lead arrives, and a message when a lead moves to a stage
  (for example Site visit). Set per website.
- **By hand:** the WhatsApp tab on a lead lists every message and has "Send WhatsApp".
- **Opt-out:** a lead marked "does not want WhatsApp", or one AiSensy reports as opted out, is never messaged again.

## 1. In AiSensy

1. Copy the API key: AiSensy → Manage / Developer → API key.
2. Make sure each template you want to use is **Approved**.
3. For each template, create an **API campaign**, pick the template and set it **Live**. Note the campaign name.
4. Optional but recommended: Manage → Optin Management → turn on **API Campaign Opt-out** with keywords such as
   STOP. AiSensy then refuses sends to people who opted out, and the CRM marks those leads.

## 2. On the server

1. Run the migration: `cd backend && npm run migrate` (adds `whatsapp_messages`, `whatsapp_config`,
   `leads.whatsapp_opt_out`, and the `whatsapp.send` / `whatsapp.manage` permissions). The deploy script does this.
2. Add `AISENSY_API_KEY=<key>` to `backend/.env` and restart the API and the worker.
3. **Test first:** set `WHATSAPP_DRY_RUN=true` to record messages as sent without calling AiSensy. Messages
   show a "Test mode" badge. Set it back to `false` for real sends.

## 3. In the CRM (Super Admin → WhatsApp)

1. **Templates:** add each AiSensy campaign: a name for the CRM, the exact AiSensy campaign name, and the template
   values in order (line 1 fills `{{1}}`, line 2 fills `{{2}}`). Values can use `{first_name}`, `{name}`, `{brand}`,
   `{project}`, `{city}`, `{advisor_name}`, `{advisor_phone}`. Empty lead fields get a polite fallback
   ("there", "your enquiry").
2. **Automatic messages:** pick the trigger (new lead, or a status), the website (or all), the template and an
   optional delay.
3. **Sending rules:** sending hours in IST (automatic messages outside them wait for the morning) and how long
   before the same template can go to the same number again (stops duplicate leads getting two welcomes).
4. Save, then **Turn WhatsApp ON**.

## Recommended templates (all websites)

One set works for MyPropertyFact, Ritz Media World, Contenaissance and Creative Thinks Media: `{brand}` becomes the
website name and `{project}` the project or service the lead asked about. Submit these in AiSensy (category
**Utility**), create an API campaign with the **same name** for each and set it Live. Then click
**Add recommended set (all websites)** in Super Admin → WhatsApp, review, and Save.

| AiSensy name | Sent when | Text |
|---|---|---|
| `mpf_welcome_image` | A new MyPropertyFact lead | **Header: Image.** Hi {{1}}, thank you for your enquiry about {{2}} on MyPropertyFact. Our property advisor will call you shortly. View the project: {{3}} |
| `crm_welcome_link` | A new Ritz Media World, Contenaissance or Creative Thinks Media lead | Hi {{1}}, thank you for your enquiry with {{2}} about {{3}}. Our team will contact you shortly. Know more: {{4}} |
| `crm_ai_call_missed` | AI call could not reach the lead | Hi {{1}}, this is {{2}}. We tried calling you about {{3}} but couldn't reach you. When would be a good time to talk? Quick replies: Call me now, Call me later, Not interested |
| `crm_contacted` | Lead moves to Contacted | Hi {{1}}, this is {{2}} from {{3}}. Thank you for your time on the call. Save my number {{4}} and message me anytime about {{5}}. |
| `crm_interested` | Lead moves to Interested | Hi {{1}}, thank you for your interest in {{2}}. {{3}} from {{4}} will call you shortly with complete details. |
| `crm_visit_confirm` | Sent by hand only (site visits are arranged by the salesperson) | Hi {{1}}, thank you for confirming. {{2}} from {{3}} will coordinate the date and time with you. Contact: {{4}}. |
| `crm_converted` | Lead moves to Converted | Hi {{1}}, congratulations and thank you for choosing {{2}}! {{3}} will guide you through the next steps. Contact: {{4}}. |

**Project image and page link.** `{page_link}` is the MyPropertyFact project page the lead enquired on, else the page
the form was on, else the website home page (tracking codes removed). A template whose Media URL is
`{project_image}` sends the image of that project: the CRM reads the `og:image` of the project page (only pages on the
lead's own website, cached 12 hours). Set a **Fallback image URL** for leads without a project page (general
enquiries); without one, those leads don't get that template.

Fill each salesperson's name and mobile in their CRM profile; otherwise the messages say "our advisor".

## After an AI call

Automatic messages can also follow the AI calling agent. In **Automatic messages**, pick one of these triggers:

- **AI call could not reach the lead:** sent once, after the last unanswered or busy attempt (not after each retry).
  Use a template such as "Hi {{1}}, we tried calling you about {{2}}…" with quick-reply buttons.
- **AI call: lead is interested / asked for a call back / is not interested:** sent after a connected call.

Wrong number and "do not call" results never get WhatsApp. The usual checks (opt-out, sending hours, repeat gap)
still apply. On the lead, these messages show as "Automatic · after AI call". Run `npm run migrate` once
(migration 026) before using them.

## What gets sent, and what doesn't

- Only website and app leads, unless **Also send to Meta and client leads** is switched on in Super Admin →
  WhatsApp. When it is off, Meta Lead Ads, client landing page and client Meta form leads get no WhatsApp at all
  (automatic or by hand), and messages already scheduled for them are skipped.
- Only leads with a valid Indian mobile number, not merged, not marked junk, and not opted out.
- Career applications and leads added by hand don't get the new-lead welcome (stage messages and sending by
  hand still work).
- AiSensy server errors are retried after 5 and 15 minutes. Account problems (wrong key, no credits, campaign not
  Live) fail at once and notify the people with `whatsapp.manage`, at most once a day per problem.
- "Sent" means AiSensy accepted the message. Delivery, read and replies are in the AiSensy dashboard; the CRM
  does not receive them yet (AiSensy's webhook format is not in its public docs).

## Consent

Meta requires that people agreed to receive WhatsApp messages. Add a line to the website, landing page and Meta
lead forms, for example: "I agree to be contacted by phone and WhatsApp about my enquiry."
