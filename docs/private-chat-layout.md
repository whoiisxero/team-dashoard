# Private chat layout

Private conversations now use a bounded message area with the composer below it. The latest loaded messages appear at the bottom, with outgoing/incoming bubbles. The existing latest-100 message query and room permissions are unchanged; this is a client update and needs no database setup.

The message list scrolls independently. A keyed renderer retains unchanged messages and restores the visible message's position on updates. When reading older messages, new arrivals show a jump-to-latest control; a person already at the bottom follows new messages. Successful sends return to the latest message. Failed sends retain the draft.

The input grows to 140px. Desktop Enter sends and Shift+Enter adds a line; touch keyboards retain Enter for a new line. IME composition does not send a message. The pane adapts to the visual viewport, with a compact layout at short keyboard heights. Q's default position stays above the composer; saved custom positions remain available. The same chat surface can still mount inside the existing private diary page, including its existing attachment controls and authenticated downloads.

Browser verification uses sample messages and scoped transport fixtures: independent scrolling, newest-message position, preserved reading anchor, stable message elements, keyboard/touch entry, failed-send drafts, account cleanup and 320/390px/short-height layouts. Existing private-room, direct-chat, attachment, embedded-room and assistant browser checks cover the related flows. Mobile keyboard height is emulated; physical keyboard/viewport behavior remains a real-device check.
