const { sendEmail } = require('../config/email');
const { getDb } = require('../config/database');

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}


async function persistContact(req, submission) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Supabase contact storage is not configured.');
  const base = url.endsWith('/') ? url.slice(0, -1) : url;
  const response = await fetch(base + '/rest/v1/contact_submissions', {
    method:'POST',
    headers:{ apikey:key, Authorization:'Bearer ' + req.customerAccessToken, 'Content-Type':'application/json', Prefer:'return=minimal' },
    body:JSON.stringify({ user_id:req.user.id, name:submission.name, email:submission.email, company:submission.company, project_type:submission.type || null, brief:submission.brief, request_ip:req.ip || '', user_agent:String(req.headers['user-agent'] || '').slice(0,500) }),
    signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Supabase contact storage returned ' + response.status + ': ' + (await response.text()).slice(0,300));
}

const contactController = {
  async submit(req, res, next) {
    try {
      const { name, email, company, type, brief } = req.body;
      const adminEmail = process.env.CONTACT_NOTIFY_EMAIL || process.env.ADMIN_EMAIL;
      if (!adminEmail) {
        return res.status(503).json({
          success: false,
          error: { code: 'EMAIL_UNAVAILABLE', message: 'Contact delivery is not configured.' },
        });
      }

      // Supabase is authoritative; don't create the recoverable mirror until it accepts the enquiry.
      try {
        await persistContact(req, { name, email, company, type, brief });
      } catch (storageError) {
        console.error('[CONTACT] Persistent storage failed:', storageError.message);
        return res.status(503).json({ success:false, error:{code:'STORAGE_UNAVAILABLE',message:'We could not save your enquiry right now. Please try again shortly.'} });
      }

      try {
        const db = getDb();
        db.prepare(`
          CREATE TABLE IF NOT EXISTS contact_submissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            company TEXT NOT NULL,
            project_type TEXT,
            brief TEXT NOT NULL,
            ip TEXT,
            user_agent TEXT,
            created_at TEXT DEFAULT (datetime('now'))
          )
        `).run();

        db.prepare(`
          INSERT INTO contact_submissions (name, email, company, project_type, brief, ip, user_agent)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          name, email, company, type || '', brief,
          req.ip || '',
          (req.headers['user-agent'] || '').substring(0, 500)
        );
      } catch (dbErr) {
        console.error('[CONTACT] DB insert error:', dbErr.message);
      }

      const adminHtml = '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:32px;background:#0c0c0e;color:#fff;">'
        + '<h2 style="color:#10B981;margin-bottom:8px;font-size:18px;">New service enquiry</h2>'
        + '<p style="color:#71717A;font-size:13px;margin-bottom:24px;">Submitted via Veyrion Studio contact form</p>'
        + '<table style="width:100%;border-collapse:collapse;">'
        + '<tr><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#71717A;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;width:120px;">Name</td><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#fff;font-size:14px;">' + escapeHtml(name) + '</td></tr>'
        + '<tr><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#71717A;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;">Email</td><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#06B6D4;font-size:14px;">' + escapeHtml(email) + '</td></tr>'
        + '<tr><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#71717A;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;">Company</td><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#fff;font-size:14px;">' + escapeHtml(company) + '</td></tr>'
        + '<tr><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#71717A;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;">Service</td><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#fff;font-size:14px;">' + escapeHtml(type || 'Not specified') + '</td></tr>'
        + '<tr><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#71717A;font-size:12px;text-transform:uppercase;letter-spacing:0.1em;vertical-align:top;">Request</td><td style="padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);color:#A1A1AA;font-size:14px;line-height:1.6;white-space:pre-wrap;">' + escapeHtml(brief) + '</td></tr>'
        + '</table>'
        + '<p style="color:#71717A;font-size:12px;margin-top:24px;">Reply to respond directly to ' + escapeHtml(name) + ' at ' + escapeHtml(email) + '</p>'
        + '</div>';

      const subject = '[Veyrion Enquiry] ' + (type || 'Service enquiry').replace(/[\r\n]+/g, ' ');
      const text = 'New enquiry from ' + name + ' at ' + company + ' (' + email + ').\nProject type: ' + (type || 'Not specified') + '\n\nBrief:\n' + brief;
      let delivered = false;
      try {
        await sendEmail({ to:adminEmail, subject, html:adminHtml, text, replyTo:email });
        delivered = true;
      } catch (mailError) {
        console.error('[CONTACT] Branded email delivery failed:', mailError.message);
      }
      if (delivered) {
        const confirmationText = 'Hi ' + name + ',\n\nThank you for contacting Veyrion Studios. We have received your project enquiry and will review it. We will reply to this email address as soon as possible.\n\nVeyrion Studios';
        const confirmationHtml = '<h1 style="font-size:22px;font-weight:500;color:#f1f0ec">Your enquiry is with us.</h1><p>Hi ' + escapeHtml(name) + ',</p><p>Thank you for reaching out to Veyrion Studios. We have received your project enquiry and will review the details.</p><p>We will reply to this email address as soon as possible.</p><p style="margin-top:28px">Veyrion Studios</p>';
        try {
          await sendEmail({ to:email, subject:'We received your Veyrion enquiry', html:confirmationHtml, text:confirmationText, replyTo:adminEmail });
        } catch (confirmationError) {
          console.error('[CONTACT] Requester confirmation failed:', confirmationError.message);
        }
      }
      return res.status(delivered ? 200 : 202).json({ success:true, message:delivered ? 'Your enquiry has been received.' : 'Your enquiry has been saved. Email notification is pending.', notification:delivered ? 'sent' : 'pending' });
    } catch (err) {
      console.error('[CONTACT] Error:', err);
      next(err);
    }
  },
};

module.exports = contactController;
