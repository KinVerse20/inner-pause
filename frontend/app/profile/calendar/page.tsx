import { redirect } from "next/navigation";

// The Google Calendar link was a placeholder that never connected (founder's
// feedback, 15 Dec 2026). Reminders before a planned Moment replace it
// (Moments → Coming up), switched on in Notifications.
export default function CalendarPage() {
  redirect("/profile/notifications");
}
