"""What the models do not get: 30 answers with a name, contact data or a college in them."""

import pytest

from interviews.hide import as_it_is, hide
from interviews.rules import places, sentences

# The typed name, the answer, and the words that must be gone.
PERSONAL: list[tuple[str, str, list[str]]] = [
    ("Asha Rao", "My name is Asha Rao. A deadlock needs four conditions.", ["Asha", "Rao"]),
    ("Asha Rao", "asha here, so a mutex has one owner.", ["asha"]),
    ("Priya Sharma", "Myself Priya Sharma from IIT Bombay. I like trees.", ["Priya", "Bombay"]),
    ("Venkatesh Iyer", "As Venkatesh I always say: measure first.", ["Venkatesh"]),
    ("S. Karthikeyan", "I am Karthikeyan, and I built the cache.", ["Karthikeyan"]),
    ("Mohammed Irfan Khan", "Irfan Khan wrote the parser, that is me.", ["Irfan", "Khan"]),
    ("Gurpreet Kaur", "GURPREET KAUR did the tests.", ["GURPREET", "KAUR"]),
    ("Ram Kumar", "My name is Ram and I store it in RAM.", ["is Ram"]),
    ("Dev Patel", "Dev Patel is my name. The dev server was slow.", ["Dev Patel"]),
    ("Anjali D'Souza", "People call me Anjali. D'Souza is my last name.", ["Anjali", "D'Souza"]),
    ("Lakshmi Narayanan", "Write to lakshmi.n99@gmail.com for the code.", ["lakshmi", "gmail"]),
    ("Arjun Nair", "My mail is arjun dot nair at gmail dot com. It works.", ["nair", "gmail"]),
    ("Arjun Nair", "Mail arjunn at the rate outlook dot com please.", ["arjunn", "outlook"]),
    ("Sneha Reddy", "Call me on +91 98765 43210 if it breaks.", ["98765", "43210"]),
    ("Sneha Reddy", "My number is 9876543210, and the queue was full.", ["9876543210"]),
    ("Sneha Reddy", "My phone is 040-2345678 at home.", ["2345678"]),
    (
        "Rahul Verma",
        "It is nine eight seven six five double four three two one.",
        ["nine eight", "two one"],
    ),
    ("Rahul Verma", "See https://github.com/rverma/notes?x=1. It sorts.", ["rverma", "github.com"]),
    ("Rahul Verma", "The demo is on rverma.dev/notes, and it is fast.", ["rverma"]),
    ("Rahul Verma", "My GitHub is rv-codes and I push each day.", ["rv-codes"]),
    ("Rahul Verma", "It is github dot com slash rverma slash notes.", ["rverma"]),
    ("Meera Joshi", "At St. Xavier's College, Mumbai I built it. It ran.", ["Xavier", "Mumbai"]),
    ("Meera Joshi", "I study at Delhi Technological University now.", ["Delhi", "Technological"]),
    ("Meera Joshi", "At the College of Engineering, Pune we had a lab.", ["Engineering", "Pune"]),
    ("Meera Joshi", "We did it at BITS Pilani in a team of three.", ["BITS", "Pilani"]),
    ("Meera Joshi", "I graduated from Thapar in Patiala last year.", ["Thapar", "Patiala"]),
    ("Meera Joshi", "i am a student at anna university and i built an app.", ["anna"]),
    ("Meera Joshi", "In NIT Trichy, Prof. Raghavan was my guide. He helped.", ["NIT", "Raghavan"]),
    ("Meera Joshi", "I am in third year at VIT Vellore. We used Redis.", ["VIT", "Vellore"]),
    (
        "Zoya Ali",
        "Zoya from Jamia, zoya.ali@jmi.ac.in, 98100 12345, www.zoya.in. So I lock A first.",
        ["Zoya", "zoya", "Jamia", "98100", "jmi"],
    ),
]

# Nothing of these is personal. A lost word here would cost a point.
TECHNICAL = [
    "A process holds one lock and waits for another one, so both wait forever.",
    "The hash of a 32 bit number has 4294967296 values, and 2147483647 is the largest int.",
    "It takes 1000000000 steps, or 10,000,000,000 for the larger input.",
    "RAM is fast, and the disk is slow. Will it fit? It may.",
    "I used socket.io, Vue.js, asp.net and node.js with self.app and System.in there.",
    "We free the lock.In this case nobody waits.",
    "In Python @property and @staticmethod are decorators.",
    "I am using Redis because Postgres was slow. I'm sure about it.",
    "This is Big O notation, and this is a stack.",
    "The first college project was small, and my university gave us a server.",
    "At this school of thought every class has one job.",
    "It is under the MIT license. The index has 12 pages of 8192 bytes.",
    "I worked at Google Cloud level with Kubernetes and learned from Martin Fowler.",
    "One two three four, then we stop.",
    "GitHub is a host for repos. LinkedIn has Kafka.",
    "The ratio is 3.14159 and the port is 8080 at 127.0.0.1.",
]


def test_there_are_thirty_texts() -> None:
    assert len(PERSONAL) == 30


@pytest.mark.parametrize(("name", "answer", "gone"), PERSONAL)
def test_who_somebody_is_goes_away(name: str, answer: str, gone: list[str]) -> None:
    seen = hide(answer, name)
    for word in gone:
        assert word not in seen.text, seen.text
        assert word not in " ".join(seen.sentences), seen.sentences


@pytest.mark.parametrize(("name", "answer", "gone"), PERSONAL)
def test_the_numbers_of_the_sentences_stay(name: str, answer: str, gone: list[str]) -> None:
    seen = hide(answer, name)
    assert len(seen.sentences) == len(places(answer))
    assert all(seen.sentences)
    # A sentence without a mark is word for word the saved one.
    for shown, saved in zip(seen.sentences, sentences(answer), strict=True):
        assert shown == saved or "[" in shown


@pytest.mark.parametrize("answer", TECHNICAL)
def test_a_technical_sentence_stays_as_it_is(answer: str) -> None:
    assert hide(answer, "Ram Will Rao").text == answer
    assert hide(answer, "Ram Will Rao").sentences == sentences(answer)


def test_practice_hides_nothing() -> None:
    answer = "My name is Asha Rao. I study at IIT Bombay."
    assert as_it_is(answer).text == answer
    assert as_it_is(answer).sentences == sentences(answer)


def test_a_name_of_strange_signs_breaks_nothing() -> None:
    for name in (".*", "((", "आशा राव", "李", "O'Neil-Smith", "  ", "a|b"):
        assert hide("A lock has an owner.", name).text == "A lock has an owner."
    assert "राव" not in hide("मेरा नाम आशा राव है", "आशा राव").text


def test_a_long_answer_takes_no_time() -> None:
    import time

    for text in (
        "a " * 4000,
        "A " * 4000,
        "9 " * 4000,
        "a.b" * 2600,
        "dot " * 2000,
        "At " * 2600,
        "A." * 4000,
    ):
        start = time.perf_counter()
        hide(text, "Asha Rao")
        assert time.perf_counter() - start < 0.5, text[:10]


def test_the_words_around_a_name_stay() -> None:
    seen = hide("My name is Asha Rao. I use Java. Delhi University taught me C.", "Asha Rao")
    assert seen.sentences == ["My name is [name].", "I use Java.", "[college] taught me C."]


def test_a_link_with_a_path_is_no_email_address() -> None:
    answer = "You can see my code at github.com/rverma."
    assert hide(answer, "Rahul Verma").text == "You can see my code at [link]."
