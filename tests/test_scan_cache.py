"""Scan distance fields are cached for the chapter being driven only, so earlier chapters' road maps can be freed."""
import gc
import threading
import weakref

from christmas import scan as scan_module
from christmas.scan import MAX_FIELDS, MAX_GRAPHS, distance_field, scan
from christmas.web import arcade_graph

from tests.test_ch08 import long_graph


class Graph(dict):
    """A road map that can be watched with a weak reference (plain dicts cannot)."""


def chapter(key, n=30):
    g = Graph(long_graph(n)); g["graphKey"] = key
    return g


def fresh():
    with scan_module._fields_lock:
        scan_module._fields.clear()


def held_graphs():
    return {id(g) for g, _ in scan_module._fields.values()}


def test_repeated_scans_on_one_leg_reuse_the_same_field():
    fresh(); g = chapter("florida-04")
    first = distance_field(g, "N30")
    assert distance_field(g, "N30") is first                       # no recomputation while driving the leg
    assert scan(g, "N30", [0, 5], scale_from="N0")["points"]


def test_realistic_and_arcade_maps_of_the_current_chapter_are_both_kept():
    fresh(); g = chapter("florida-05"); a = arcade_graph(g)
    real, arc = distance_field(g, "N30"), distance_field(a, "N30")
    assert distance_field(g, "N30") is real and distance_field(a, "N30") is arc
    assert len(held_graphs()) == 2


def test_moving_to_another_chapter_releases_the_previous_road_map():
    fresh(); old = chapter("florida-06"); watch = weakref.ref(old)
    distance_field(old, "N30"); del old; gc.collect()
    assert watch() is not None                                      # still the current chapter: kept
    distance_field(chapter("florida-07"), "N30"); gc.collect()
    assert watch() is None, "the previous chapter's road map is still held by the scan cache"


def test_fast_travel_back_to_a_rebuilt_chapter_gives_correct_fields():
    fresh(); a1, b = chapter("florida-08"), chapter("florida-09", 20)
    expected = dict(distance_field(a1, "N30"))
    distance_field(b, "N20")
    a2 = chapter("florida-08")                                      # rebuilt: a new object with the same roads
    assert distance_field(a2, "N30") == expected
    assert all(g is a2 for g, _ in scan_module._fields.values())   # only the chapter being driven


def test_cache_never_exceeds_its_bounds_and_drops_the_least_recently_used():
    fresh(); maps = [chapter("florida-10") for _ in range(4)]
    for g in maps:
        for dest in ("N10", "N20", "N30"):
            distance_field(g, dest)
            assert len(scan_module._fields) <= MAX_FIELDS and len(held_graphs()) <= MAX_GRAPHS
    assert held_graphs() == {id(maps[2]), id(maps[3])}
    assert (id(maps[3]), "N30") in scan_module._fields


def test_a_field_is_never_shared_between_different_maps():
    fresh(); a, b = chapter("florida-11"), chapter("florida-11")
    assert distance_field(a, "N30") is not distance_field(b, "N30")


def test_concurrent_requests_stay_correct_and_bounded():
    fresh(); maps = [chapter(f"florida-{12 + i % 3}") for i in range(6)]
    expected = dict(distance_field(chapter("x"), "N30")); errors = []

    def drive(g):
        try:
            for _ in range(5):
                assert distance_field(g, "N30") == expected
        except Exception as e:                                       # pragma: no cover - reported below
            errors.append(e)
    threads = [threading.Thread(target=drive, args=(g,)) for g in maps]
    [t.start() for t in threads]; [t.join() for t in threads]
    assert not errors and len(scan_module._fields) <= MAX_FIELDS and len(held_graphs()) <= MAX_GRAPHS
