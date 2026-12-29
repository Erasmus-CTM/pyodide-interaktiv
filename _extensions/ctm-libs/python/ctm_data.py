"""Read Measurement CSV 0.1 from local files. Times are never resampled."""
# SPDX-License-Identifier: AGPL-3.0-or-later

from array import array
import math
from pathlib import Path
import re

import numpy as np

_IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_NUMBER = re.compile(r"-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")
_CONTROLS = ("elapsed_ms", "event", "event_seq")


class RecordingError(ValueError):
    """A format error with a one-based line and, when known, field."""

    def __init__(self, line, field, reason):
        self.line = line
        self.field = field
        super().__init__(f"Line {line}" + (f", {field}" if field else "") + f": {reason}")


def _records(stream):
    # Read bytes so that text-mode newline conversion cannot hide a bare CR.
    for line, raw in enumerate(stream, 1):
        if line == 1:
            raw = raw.removeprefix(b"\xef\xbb\xbf")
        if raw.endswith(b"\n"):
            raw = raw[:-1].removesuffix(b"\r")
        if not raw:
            raise RecordingError(line, None, "Remove the blank row.")
        try:
            yield line, raw.decode("utf-8").split(",")
        except UnicodeDecodeError as exc:
            raise RecordingError(line, f"byte {exc.start + 1}", "Save the file as UTF-8.") from None


def _header(names):
    if names[0] != "elapsed_ms":
        raise RecordingError(1, "column 1", "Start the header with elapsed_ms.")
    seen = set()
    for i, name in enumerate(names, 1):
        if not _IDENTIFIER.fullmatch(name):
            raise RecordingError(1, f"column {i}", "Use letters A-Z or a-z, digits and underscores. Start with a letter or underscore.")
        if name in seen:
            raise RecordingError(1, name, "Duplicate column name.")
        seen.add(name)
    markers = "event" in seen or "event_seq" in seen
    if markers and tuple(names[:3]) != _CONTROLS:
        raise RecordingError(1, "column 2", "Place event,event_seq together immediately after elapsed_ms.")
    channels, states = [], []
    for name in names[3 if markers else 1:]:
        if name.startswith("v_"):
            if not _IDENTIFIER.fullmatch(name[2:]):
                raise RecordingError(1, name, "After v_ start the state name with a letter or underscore.")
            states.append(name)
        elif states:
            raise RecordingError(1, name, "Put all measurement channels before the v_ states.")
        else:
            channels.append(name)
    if not channels:
        raise RecordingError(1, None, "Include at least one measurement channel.")
    return markers, tuple(channels), tuple(states)


def _integer(text, line, field):
    digits = text.lstrip("0") or "0"
    if not (text.isascii() and text.isdigit()) or len(digits) > 10 or int(digits) > 2147483647:
        raise RecordingError(line, field, "Use a whole number from 0 to 2147483647.")
    return int(digits)


def _number(text, line, field):
    if _NUMBER.fullmatch(text):
        value = float(text)
        if math.isfinite(value):
            return value
    raise RecordingError(line, field, "Enter a finite number with a decimal point if needed.")


class _Table:
    def __init__(self, times, values, states):
        self.elapsed_ms = np.asarray(times, dtype=np.int64)
        self.time = self.elapsed_ms / 1000
        self.states = states
        self._values = {name: np.asarray(column) for name, column in values.items()}

    def __len__(self):
        return len(self.elapsed_ms)

    def __getitem__(self, name):
        """One measurement or state column. Unassigned states are np.nan."""
        return self._values[name]


class Events(_Table):
    """Marker snapshots in file order, including ties and repeated codes."""

    def __init__(self, times, values, states, codes):
        super().__init__(times, values, states)
        self.code = np.asarray(codes, dtype=np.int64)
        self.sequence = np.arange(1, len(self) + 1, dtype=np.int64)


class Recording(_Table):
    """Sample columns in file order, with a separate events table."""

    def __init__(self, times, values, states, channels, events):
        super().__init__(times, values, states)
        self.channels = channels
        self.events = events

    def summary(self):
        """Return a printable summary. Intervals describe samples only."""
        times = self.elapsed_ms
        lines = [f"{len(self)} samples ({times[0]} to {times[-1]} ms), {len(self.events)} events",
                 "Channels: " + ", ".join(self.channels)]
        if self.states:
            lines.append("States: " + ", ".join(self.states))
        if len(self.events):
            markers = self.events.elapsed_ms
            lines.append(f"Events: {markers[0]} to {markers[-1]} ms")
        if len(self) > 1:
            dt = np.diff(times)
            lines.append(f"Sample intervals (ms): min {dt.min()}, median {np.median(dt):g}, max {dt.max()}")
        else:
            lines.append("One sample, no intervals.")
        return "\n".join(lines)

    def plot(self, *names, markers=False, ax=None):
        """Plot selected columns (default all channels) and return the Axes."""
        if ax is None:
            import matplotlib.pyplot as plt
            _, ax = plt.subplots()
        for name in names or self.channels:
            ax.plot(self.time, self[name], ".-", label=name)
        if markers:
            for t in np.unique(self.events.time):
                ax.axvline(t, color="0.4", linestyle=":", linewidth=1)
        ax.set_xlabel("Elapsed time (s)")
        ax.legend()
        return ax


def recording(path):
    """Validate and read a Measurement CSV path, preserving its actual clock."""
    with Path(path).open("rb") as stream:
        rows = _records(stream)
        _, names = next(rows, (1, [""]))
        markers, channels, states = _header(names)
        start = 3 if markers else 1
        samples = {name: array("d") for name in channels + states}
        events = {name: array("d") for name in states}
        sample_times, event_times, codes = array("q"), array("q"), array("q")
        first_assignment = {}
        previous = -1
        line = 1
        for line, fields in rows:
            if len(fields) != len(names):
                raise RecordingError(line, None, f"Expected {len(names)} fields, found {len(fields)}.")
            time = _integer(fields[0], line, "elapsed_ms")
            if time < previous:
                raise RecordingError(line, "elapsed_ms", "Time went backwards.")
            previous = time
            code = _integer(fields[1], line, "event") if markers else 0
            seq = _integer(fields[2], line, "event_seq") if markers else 0
            if code:
                if seq != len(codes) + 1:
                    raise RecordingError(line, "event_seq", f"Expected event number {len(codes) + 1}.")
                codes.append(code)
                event_times.append(time)
            else:
                if seq:
                    raise RecordingError(line, "event_seq", "Use 0 on a sample row.")
                if sample_times and time == sample_times[-1]:
                    raise RecordingError(line, "elapsed_ms", "Two samples have the same time.")
                if event_times and time == event_times[-1]:
                    raise RecordingError(line, "elapsed_ms", "Put the sample before events at the same time.")
                sample_times.append(time)

            for i, name in enumerate(channels, start):
                if code:
                    if fields[i]:
                        raise RecordingError(line, name, "Leave measurements empty on event rows.")
                elif not fields[i]:
                    raise RecordingError(line, name, "A sample needs a measurement here.")
                else:
                    samples[name].append(_number(fields[i], line, name))

            target = events if code else samples
            for i, name in enumerate(states, start + len(channels)):
                if fields[i]:
                    first_assignment.setdefault(name, time)
                    value = _number(fields[i], line, name)
                elif time > first_assignment.get(name, time):
                    raise RecordingError(line, name, "A previously assigned state is missing.")
                else:
                    value = math.nan
                target[name].append(value)

        if not sample_times:
            raise RecordingError(line, None, "Include at least one sample row.")
        table = Events(event_times, events, states, codes)
        return Recording(sample_times, samples, states, channels, table)
