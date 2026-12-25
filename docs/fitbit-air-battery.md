# The band's battery

The header's band icon (`src/ui/shells/SyncStatus.tsx`) shows the Fitbit Air's battery, such as "37%". When there is no reading from the last 12 hours it shows
how long ago the last sync was. A charging band shows a bolt, and 20 % or less turns the number to the warning colour.

Settings › Data source has the last reading with its age, and **Last charged**. The band can't say when it was charged, so Pulse notes the last reading that saw it
charging, or that had risen by 3 points or more.

The rules are in `src/health/airBattery.ts`, the reading itself in `modules/pulse-air`.

## Where the number comes from

The Air has no standard Bluetooth battery service. Its battery sits behind Fitbit's own channel, the one Google Health syncs over. `modules/pulse-air` carries the
open-source stack of that channel (Golden Gate) and a port of the battery read from [fitbit-air](https://github.com/ThoreKoritzius/fitbit-air). The licences are in
[`modules/pulse-air/NOTICE.md`](../modules/pulse-air/NOTICE.md).

```mermaid
flowchart TD
  S[Pulse open, Data source opened,<br/>or the background task] --> D{Time for a read?<br/>Nearby devices allowed?<br/>A Fitbit Air paired?}
  D -->|no| K[Keep the last reading]
  D -->|yes| C[Connect to the paired band]
  C --> Q{Is Google Health syncing?}
  Q -->|yes, wait up to 10 s| Q
  Q -->|no| R[Read the battery]
  R --> H[Hand the band back to Google Health]
  H --> A[(AsyncStorage pulse.air.battery)]
```

## Limits

- **A read disturbs Google Health a little.** For about a minute afterwards its Alarms and band settings say they can't sync. Its data sync isn't affected. So a read
  happens every 5 minutes while Pulse is open, every 2 while the band charges, when Data source opens and the last read is over a minute old, and at most hourly from
  the background.
- **It never asks for a permission.** It reads only when Nearby devices is already allowed, which Settings › Live heart rate asks for.
- **The channel is private,** so an update of the band could break it. Then the header falls back to the sync's age and `air.battery.failed` is reported
  ([telemetry.md](telemetry.md)).
- **arm64 only.** Other phones show the sync's age.
- **It is device status, not health data.** It stays in AsyncStorage, never in SQLite.
