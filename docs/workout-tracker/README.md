# Recording a workout

Pulse records a workout from a heart-rate band over Bluetooth, shows the numbers live, and hands the finished session to Health Connect. What the
screens show is in [whoop-ui.md](whoop-ui.md).

## Recording

Choose Walking, Running, Cycling, Strength, HIIT or Other workout. The heart rate comes from a band that shares it over the standard Bluetooth heart rate
service. On a Fitbit Air that is Google Health › Fitbit Air › Connections › Share heart rate. Connect the band in Pulse, then start.

The Android service in `modules/pulse-workouts` owns the recording. The screens only read it, so leaving Pulse or locking the phone stops nothing.

```mermaid
flowchart TD
  S[Start] --> V["Foreground service (WorkoutService.kt)<br/>Bluetooth link, clock, wake lock"]
  V --> J[(Journal: a private file,<br/>saved every 5 seconds)]
  J --> R["workoutRecorder.ts<br/>copies new samples once a second"]
  R --> D[(pulse-workouts.db)]
  D --> L[Live screen]
  V --> N[Notification: time, bpm, zone,<br/>Pause and Finish]
  R -->|Finish| X["saveExercise: type, start, end, title"]
  X --> H[(Health Connect)]
  H --> I[Read back, stored as an activity,<br/>its day rescored]
  H -->|the next syncs| B[The band's own heart rate:<br/>the workout's final score]
```

## Live numbers are for looking

- Strain, zones and calories on the live screen come from `src/live/activityView.ts`, on the same formulas as the day's Strain. None of it is stored as a
  score. The finished workout is scored from the heart rate the band writes to Health Connect later.
- The day's Strain, the target, the maximum heart rate and the body figures are read once at Start and kept with the workout, so a sync in the middle can't
  count the same minutes twice.
- **A gap adds nothing.** A pause, a lost link or more than 10 seconds without a reading ends a stretch, and nothing is filled in between.
- The band shares heart rate only. Steps, distance and pace appear on the activity's page once Google Health has synced them.

## Losing the band

Fifteen seconds without a beat, or twenty without a connection, start another try, each a little later than the one before. After six failed tries the recorder
pauses the workout, so neither the clock nor the wake lock runs on without data. Resume tries again.

## Finishing

- **Under 2 minutes** a workout can only be continued or discarded: the import drops shorter ones (`MIN_EXERCISE_SEC`).
- Finish writes one exercise session to Health Connect. This is the only thing Pulse writes there. It asks for that permission at Start and records without
  it too. The workout then stays on the phone, and Pulse tries to write it whenever the app comes back to the front.
- Once it has been read back, `/workout/[id]` opens the ordinary activity page. The recorded copy keeps the live trace.
- Deleting a workout deletes its session in Health Connect first. When that fails, the workout stays so that the person can try again.

## When it is interrupted

Android can end the process. The workout then comes back as **Interrupted** with everything saved so far, at most 5 seconds short, and waits for Resume or
Finish. No sample is made up. `workouts` has its own database file, so importing the history again never touches it.

A reset (Delete Everything) sets a marker first and finishes the clear on the next start if it was cut off. It doesn't run while a workout is active.

## Notification

Start and Resume need the notification permission and the **Workout recording** channel, because Android shows a running service only that way. The card is
public, so heart rate and zone show on the lock screen. A person can hide it in Android's own settings.

## Strength

A strength workout can take its sets while it runs. The scoring is in [`../algorithms/muscular-load.md`](../algorithms/muscular-load.md).

## Checks

`src/live/*.test.ts` covers gaps, sessions, live Strain and the recorder's steps. The Kotlin tests ([testing.md](../testing.md)) cover the journal, recovery and the
notification. An emulator has no band, so check these on a phone after a change to the service:

1. Start with a real band, and see heart rate arrive.
2. Lock the phone for a few minutes. The time and the trace have no hole.
3. Walk out of reach and come back. The trace breaks and goes on.
4. Pause, resume and finish from the notification.
5. Finish, and find the workout in Google Health and on its day in Pulse. Delete it, and it is gone from both.
