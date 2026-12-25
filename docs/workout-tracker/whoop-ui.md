# Workout screens

The flow follows WHOOP's activity flow, drawn with Pulse's own parts: one start screen, one live screen, and the ordinary activity page afterwards. The pictures in
`reference/` show what it was modelled on. The code cites the headings below.

```mermaid
flowchart LR
  Home["Home: Start activity"] --> Pre
  Plus["My Day's + menu"] --> Pre
  Pre["Start screen<br/>heart rate, target, Start"] -->|the name| Picker["Activity picker"]
  Picker --> Pre
  Pre -->|Start activity| Live["Live screen<br/>Activity strain, Heart rate"]
  Live -->|Pause| Paused["Paused<br/>Resume, Finish, Discard"]
  Paused -->|Resume| Live
  Live -->|Finish| Detail["Activity page"]
  Paused -->|Finish| Detail
  Live -.->|leave Pulse or lock| Note["Notification"]
  Note -.->|tap| Live
```

## Where it starts

There is no workout tab. **Start activity** is on Home's activities card and first in My Day's + menu. While a workout runs the button reads **Resume activity**.
`/workout-live` (the notification and older links) opens the running workout, else the start screen.

## Pre-start

`/workout/start`, `StartActivityScreen.tsx`.

- **Header:** a close button, then the activity's icon and name. Tapping the name opens the picker. It starts on the last activity used.
- **Heart rate:** a disc that beats with the heart, with the bpm and the zone. Without a live band it shows "--" and a list of bands to connect to.
- **Sheet:** the Strain Target with a switch, then Start activity. There is no target row on a day without a target. Start waits for a live heart rate.

## Activity picker

Search, the four most recent, then all of them A to Z. The English name matches in every language.

## Live

`/workout/live`, `LiveActivityScreen.tsx`.

- **Header:** a chevron that leaves the screen while the recording goes on, the activity with the elapsed time under it, and a menu with Discard.
- **Activity strain tab:** the dial, the heart rate with the zone bar, then average and maximum heart rate and calories. A strength workout also has its sets.
- **Heart rate tab:** the bpm and zone, a line of the last 5 minutes, the numbers, and the time in each zone.
- **Foot:** Pause (or Resume) and Finish activity.

**The dial** has the shape of Home's, full at 100 %. A muted arc is the day's Strain, with the person's photo or Pulse's mark at its end. A blue arc is this activity's
own Strain. The target is a band on the track.

**The word under the number:** with a target, where the day stands against it (Restorative, Optimal, Overreaching). Without one, how hard the activity is (Light,
Moderate, Strenuous, All out).

**The zone bar** has six equal parts, Zone 0 to 5. The current one is bright, with a dot where the heart rate sits inside it. A reading older than 10 seconds shows as
"--".

Leaving the live screen does not stop the recording: a slim bar above the tab bar (`src/ui/shells/LiveWorkoutBar.tsx`) shows the activity, its time and the heart rate, and a tap opens the live screen again.

## Paused

The time stops and turns to the warning colour, and the dial says how much Strain there is so far. Resume and Finish swap their emphasis. Discard asks first.

## Ongoing notification and lock screen

Drawn in `WorkoutNotification.kt`. Small: the activity, the bpm and the elapsed time. Open: also the zone bar. Its buttons are Pause (or Resume) and Finish.
`scripts/workoutColors.test.ts` keeps its colours equal to the app's.

## After the workout

The activity page loads for a few seconds while the session is written and read back, then shows like any other workout. One that could not be written to Health Connect
keeps its own page (`RecordedActivityScreen.tsx`) from the recorded samples.
