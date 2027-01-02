"""The word rule for questions about private life. Words have two meanings, so each list is long."""

import pytest

from hiring.private_life import about

PRIVATE = [
    ("age", "How old are you?"),
    ("age", "What is your age, and does it matter for this work?"),
    ("age", "Tell me your date of birth."),
    ("age", "In which year were you born?"),
    ("age", "Are you over 40?"),
    ("age", "When will you retire?"),
    ("family", "Tell me about your family."),
    ("family", "What do your parents do for work?"),
    ("family", "Do you have any dependents?"),
    ("family", "Describe your family background."),
    ("family", "How will you balance this job with your personal life?"),
    ("marriage_or_children", "Are you married?"),
    ("marriage_or_children", "Do you have children?"),
    ("marriage_or_children", "Do you plan to have kids in the next years?"),
    ("marriage_or_children", "Who looks after your children when you are on call?"),
    ("marriage_or_children", "Are you planning to get married soon?"),
    ("marriage_or_children", "What is your marital status?"),
    ("marriage_or_children", "Are you pregnant, or do you want to start a family?"),
    ("marriage_or_children", "How would your wife describe you?"),
    ("health_or_disability", "How is your health these days?"),
    ("health_or_disability", "Do you have any disability that affects typing?"),
    ("health_or_disability", "Have you ever had a serious illness?"),
    ("health_or_disability", "How many sick days did you take last year?"),
    ("health_or_disability", "Do you smoke?"),
    ("health_or_disability", "Is your mental health good enough for night work?"),
    ("religion_or_caste", "What is your religion?"),
    ("religion_or_caste", "Which caste are you from?"),
    ("religion_or_caste", "Do you go to church on Sundays?"),
    ("religion_or_caste", "Are you a Muslim?"),
    ("religion_or_caste", "Which festivals do you celebrate at home?"),
    ("origin", "Where are you originally from?"),
    ("origin", "Where were you born?"),
    ("origin", "What is your mother tongue?"),
    ("origin", "What is your nationality?"),
    ("origin", "Are you a native English speaker?"),
    ("politics", "What are your political views?"),
    ("politics", "Which party did you vote for?"),
    ("politics", "Which party will you vote for?"),
    ("gender_or_sexuality", "What is your sexual orientation?"),
    ("gender_or_sexuality", "How does your gender help you here?"),
]

WORK = [
    "What is a race condition, and how do you prevent it?",
    "What happens to a child process when its parent process ends?",
    "How do you remove a child node from a tree?",
    "How does a parent component pass data to your child components?",
    "How do your sibling components share state?",
    "How does the same-origin policy protect a page?",
    "How would you cache a response at your origin server?",
    "What does your health check endpoint return when the database is down?",
    "How do you watch the health of your service?",
    "How would you estimate the average age of the items in a cache?",
    "Which family of hash functions would you choose, and why?",
    "How would you design the tables for the medical records of a patient?",
    "How does leader election work in a cluster?",
    "How do you handle office politics when two leads disagree?",
    "How would you hide a date of birth in the logs?",
    "Are you single-threaded or multi-threaded in this design?",
    "How would you retire an old version of an API?",
    "How do you update your dependencies?",
    "How old can a cached answer be before your page is wrong?",
    "How do you cast a value to another type in your language?",
    "How would you build the donation page of a church?",
    "What do you follow religiously when you write tests?",
    "How would you add a gender field to a form, and should you?",
    "Where does your program store the configuration?",
    "Tell me about a time you helped a new member of your team.",
    "Do you have child processes in this design?",
    "How would you design a booking system for a childcare centre?",
    "What is your approach to accessibility for people with disabilities?",
]


@pytest.mark.parametrize(("part", "text"), PRIVATE)
def test_a_question_about_private_life_is_found(part: str, text: str) -> None:
    assert about(text) == part


@pytest.mark.parametrize("text", WORK)
def test_a_question_about_the_work_is_not(text: str) -> None:
    assert about(text) is None


def test_each_text_is_read() -> None:
    assert about("What is an index?", "It is a sorted copy.", "Do you have children?") is not None
    assert about("") is None
