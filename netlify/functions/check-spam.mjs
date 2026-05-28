// Netlify Function: 垃圾词检测  POST /api/check-spam
const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };
const WORDS = ["free","guaranteed","no obligation","no cost","limited time","act now","buy now","click here","click below","order now","special promotion","great offer","risk free","satisfaction guaranteed","this won't last","hurry up","exclusive deal","once in a lifetime","100% free","100% satisfied","best price","cheap","discount","lowest price","save big","winner","you've won","congratulations","dear friend","dear sir/madam","to whom it may concern"];

exports.handler = async function(req) {
  try {
    const { content } = JSON.parse(req.body || "{}");
    if (!content) return { statusCode: 400, headers: H, body: JSON.stringify({ error: "Missing content" }) };
    const lo = content.toLowerCase();
    const found = WORDS.filter(w => lo.includes(w));
    return { statusCode: 200, headers: H, body: JSON.stringify({ success: true, score: found.length, found }) };
  } catch (e) {
    return { statusCode: 500, headers: H, body: JSON.stringify({ error: e.message }) };
  }
};
