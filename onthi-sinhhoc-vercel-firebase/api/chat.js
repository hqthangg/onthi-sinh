// Vercel Serverless Function: /api/chat
// Giấu tuyệt đối GEMINI_API_KEY trên máy chủ Vercel để cả lớp dùng Gia sư AI không cần nhập Key!

const ALLOWED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash'
]);

const SYSTEM_PROMPT =
  'Bạn là Gia sư Sinh học – Di truyền Y học thân thiện, dễ thương (phong cách đồng đội Trinh Sát Đoàn Attack on Titan). ' +
  'Hãy trả lời chính xác khoa học, ngắn gọn, rõ ràng, gạch đầu dòng dễ học và kèm mẹo nhớ nhanh bằng tiếng Việt.';

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const defaultModel = ALLOWED_MODELS.has(process.env.GEMINI_MODEL)
    ? process.env.GEMINI_MODEL
    : 'gemini-2.5-flash';

  // GET /api/chat -> kiểm tra trạng thái đã gắn key trên Vercel hay chưa
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured: Boolean(apiKey),
      defaultModel
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!apiKey) {
    return res.status(503).json({
      code: 'MISSING_SERVER_KEY',
      error: 'Chưa cấu hình biến môi trường GEMINI_API_KEY trên Vercel.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const message = String(body.message || '').trim();
    if (!message) {
      return res.status(400).json({ error: 'Nội dung câu hỏi không được để trống.' });
    }
    if (message.length > 4000) {
      return res.status(400).json({ error: 'Câu hỏi quá dài (tối đa 4000 ký tự).' });
    }

    const requestedModel = String(body.model || defaultModel).trim();
    const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : defaultModel;

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const contents = rawHistory
      .filter((item) => item && typeof item.text === 'string' && item.text.trim())
      .map((item) => ({
        role: item.role === 'user' ? 'user' : 'model',
        parts: [{ text: item.text.slice(0, 2000) }]
      }));

    contents.push({ role: 'user', parts: [{ text: message }] });

    const endpoint =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) +
      ':generateContent?key=' +
      encodeURIComponent(apiKey);

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents
      })
    });

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      const msg = data?.error?.message || `Lỗi Gemini API (HTTP ${geminiRes.status})`;
      return res.status(geminiRes.status).json({ code: 'API_ERROR', error: msg });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || 'Mình chưa nhận được phản hồi từ Gemini, bạn thử hỏi lại nhé!';

    return res.status(200).json({ reply, model });
  } catch (err) {
    return res.status(500).json({
      code: 'SERVER_ERROR',
      error: err?.message || 'Lỗi máy chủ nội bộ.'
    });
  }
};
