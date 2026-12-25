# 0008. Flags are facts, and they never change a score

- Status: accepted
- Date: 2026-12-25

## Context

A recruiter wants to know if an answer is the candidate's own. Many tools try to detect AI-written text or 'suspicious' behaviour. Such detectors blame honest people, and nobody can check them.

## Decision

Dvara records five facts. It does not judge them.

| Flag | Exact meaning |
|---|---|
| The tab was left | The page lost the focus for 3 seconds or more. With the start time and the length. |
| Text was pasted | More than 40 characters came into an answer or the code in one step. With the number of characters. |
| A follow-up on the own answer failed | A deep answer was followed by a surface answer to a question about the same words. The flag shows both. |
| No face | The camera check found no face for 10 seconds in a row. |
| More than one face | The camera check found two or more faces for 5 seconds in a row. |

- The camera check runs in the candidate's browser with MediaPipe. No video leaves the browser.
- A camera flag saves one still picture, 320 pixels wide. At most one flag per minute and 20 per interview.
- The candidate sees the same pictures on the last page. A daily job deletes them after 30 days.
- The candidate can refuse the camera check. The report then says 'camera off'. This is not a flag.
- Flags stand next to the scores. They never change them. The page tells the recruiter to read the answer first.
- Students get the same signals as private tips, without the camera. Nobody else sees them.

## Options considered

- Detection of AI-written text: out. It cannot be proven to the candidate.
- Eye tracking and voice analysis: out. They measure the person, not the answer.
- No checks at all: simple, but the third track of the brief asks for them, and recruiters need some signal.

## Consequences

- A face check can fail in a dark room or with some faces. So the flag says 'no face found' and shows the picture. A person decides what it means.
- A second screen or a phone next to the computer stays invisible. The page for recruiters says this. The follow-up on the own answer is the strongest check.
- Leaving the tab can be innocent. The consent page tells the candidate before the start that it is recorded.
