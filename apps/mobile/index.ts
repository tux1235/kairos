// The bundle's entry. The radar's background task (#548) is defined here, before the router,
// because a launch with no screen (the OS running the task while Kairos is closed) never renders
// the root, so nothing under `app/` is loaded on it.
import './src/radar-background';
// So is the Android widget's (#718), which the launcher runs with Kairos closed.
import './src/widget-task';
import 'expo-router/entry';
