import webpush from 'web-push';

// VAPID-Daten aus den Vercel-Umgebungsvariablen laden
webpush.setVapidDetails(
  'mailto:deine-email@beispiel.de',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

export default async function handler(req, res) {
  // Optionaler Schutz, damit nicht jeder den Endpunkt aufrufen kann
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Nicht autorisiert' });
  }

  try {
    // 1. Datum für morgen berechnen (Format: YYYY-MM-DD)
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowString = tomorrow.toISOString().split('T')[0];

    // 2. TODO: Hier holst du deine gespeicherten Hausaufgaben & Abos aus deiner Datenbank (z. B. Firestore)
    const hausaufgabenMorgen = []; // Beispiel: [{ fach: 'Mathe', titel: 'Arbeitsblatt S. 12' }]
    const subscriptions = [];      // Beispiel: gespeicherte Push-Subscription-Objekte

    if (hausaufgabenMorgen.length === 0 || subscriptions.length === 0) {
      return res.status(200).json({ message: 'Nichts zu senden.' });
    }

    // 3. Nachrichtentext zusammenbauen
    const payload = JSON.stringify({
      title: 'Erinnerung für morgen',
      body: `Du hast noch ${hausaufgabenMorgen.length} Aufgabe(n) für morgen offen (${tomorrowString}).`,
    });

    // 4. Push an alle gespeicherten Geräte schicken
    await Promise.all(
      subscriptions.map((sub) =>
        webpush.sendNotification(sub, payload).catch((err) => {
          console.error('Fehler beim Senden an ein Gerät:', err.statusCode);
        })
      )
    );

    return res.status(200).json({ ok: true, sent: subscriptions.length });
  } catch (error) {
    console.error('Fehler in send-reminders:', error);
    return res.status(500).json({ error: 'Interner Serverfehler' });
  }
}
