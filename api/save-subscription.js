export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const subscription =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
      return res.status(400).json({ error: "Ungültige Subscription-Daten" });
    }

    // Wichtig: Serverless Functions haben keinen dauerhaften lokalen Speicher.
    // Hier musst du das Abo in einer Datenbank speichern (z. B. Firestore, Supabase, Vercel KV/Redis).
    // Beispiel-Log für den Test:
    console.log("Neue Push-Subscription erhalten:", subscription.endpoint);

    // TODO: Speicherung einbauen, z. B.:
    // await saveToDatabase(subscription);

    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error("Fehler in save-subscription:", error);
    return res.status(500).json({ error: "Interner Serverfehler" });
  }
}
