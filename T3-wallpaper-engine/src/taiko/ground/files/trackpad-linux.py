# [cheesecake] every finger on the touchpad, for a page on this Linux computer; reads only while a song or the setup asks
# [cheesecake] answers like trackpad.cs does on Windows; standard library only
import fcntl
import json
import os
import secrets
import select
import struct
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

EVENT = struct.Struct("llHHi")
EV_SYN, EV_ABS = 0, 3
SYN_REPORT, SYN_DROPPED = 0, 3
SLOT, X, Y, TOOL, ID = 0x2F, 0x35, 0x36, 0x37, 0x39
PALM = 2
EVIOCGRAB = 0x40044590


# [cheesecake] ioctl numbers
def reading_ioctl(nr, size):
    return (2 << 30) | (size << 16) | (ord("E") << 8) | nr


def abs_info(fd, code):
    """value, minimum, maximum, fuzz, flat, resolution"""
    data = fcntl.ioctl(fd, reading_ioctl(0x40 + code, 24), bytes(24))
    return struct.unpack("6i", data)


# [cheesecake] parser
class Slots:
    """Multitouch protocol B: the kernel says only what changed, so every slot keeps its values."""

    def __init__(self, x_range, y_range, count, state):
        self.x_range, self.y_range, self.count = x_range, y_range, count
        # () -> (current slot, {code: value of each slot})
        self.state = state
        self.known, self.rest, self.dropped = set(), b"", False
        self.resync()

    def resync(self):
        self.slot, values = self.state()
        self.values = {code: list(values[code]) for code in (ID, X, Y, TOOL)}

    def feed(self, data):
        """Takes bytes of the event stream; gives the fingers at the end of each moment."""
        data = self.rest + data
        whole = len(data) - len(data) % EVENT.size
        self.rest = data[whole:]
        for _, _, kind, code, value in EVENT.iter_unpack(data[:whole]):
            if kind == EV_SYN and code == SYN_DROPPED:
                self.dropped = True
            elif kind == EV_SYN and code == SYN_REPORT:
                if self.dropped:
                    self.dropped = False
                    self.resync()
                yield self.fingers()
            elif self.dropped or kind != EV_ABS:
                continue
            elif code == SLOT:
                self.slot = value
            elif code in self.values and 0 <= self.slot < self.count:
                self.values[code][self.slot] = value

    def fingers(self):
        down = []
        for slot in range(self.count):
            finger = self.values[ID][slot]
            # [cheesecake] a finger that lands flat later on stays a finger
            if finger < 0 or (self.values[TOOL][slot] == PALM and finger not in self.known):
                continue
            x = share(self.values[X][slot], *self.x_range)
            y = share(self.values[Y][slot], *self.y_range)
            down.append([finger, x, y])
        self.known = {finger for finger, _, _ in down}
        return down


def share(value, low, high):
    return round(min(1, max(0, (value - low) / max(1, high - low))), 5)


def millimetres(info_x, info_y):
    width, height = ((info[2] - info[1]) / info[5] if info[5] > 0 else 0 for info in (info_x, info_y))
    if width > 0 and height > 0:
        return round(width, 2), round(height, 2)
    # [cheesecake] some pads do not say; a usual width, in the shape of their ranges
    return 100, round(100 * (info_y[2] - info_y[1]) / max(1, info_x[2] - info_x[1]), 2)


# [cheesecake] devices
def touchpads(listing):
    """Event names of the touchpads in /proc/bus/input/devices, which anyone may read."""
    found = []
    for block in listing.split("\n\n"):
        bits, event = {}, None
        for line in block.splitlines():
            if line.startswith("H: Handlers="):
                names = line.split("=", 1)[1].split()
                event = next((name for name in names if name.startswith("event")), None)
            elif line.startswith("B: "):
                name, words = line[3:].split("=", 1)
                value = 0
                for word in words.split():
                    value = (value << (8 * struct.calcsize("l"))) | int(word, 16)
                bits[name] = value
        prop, axes = bits.get("PROP", 0), bits.get("ABS", 0)
        # [cheesecake] a pointer, not a touch screen (direct), nor an old pad that only boxes its fingers in
        if event and prop & 0b1011 == 0b0001 and all(axes >> code & 1 for code in (SLOT, X, Y, ID)):
            found.append(event)
    return found


class Pad:
    def __init__(self, path):
        self.fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
        x, y = abs_info(self.fd, X), abs_info(self.fd, Y)
        self.contacts = abs_info(self.fd, SLOT)[2] + 1
        self.width, self.height = millimetres(x, y)
        self.slots = Slots(x[1:3], y[1:3], self.contacts, self.state)

    def state(self):
        values = {}
        for code in (ID, X, Y, TOOL):
            data = bytearray(struct.pack(f"I{self.contacts}i", code, *[0] * self.contacts))
            try:
                fcntl.ioctl(self.fd, reading_ioctl(0x0A, len(data)), data)
            except OSError:
                # [cheesecake] only the tool type may be missing
                if code != TOOL:
                    raise
            values[code] = struct.unpack(f"I{self.contacts}i", data)[1:]
        return abs_info(self.fd, SLOT)[0], values

    def read(self):
        return self.slots.feed(os.read(self.fd, EVENT.size * 256))

    def grab(self):
        # [cheesecake] holds pointer, clicks and gestures; closing the file gives them back, a kill too
        fcntl.ioctl(self.fd, EVIOCGRAB, 1)

    def close(self):
        os.close(self.fd)


def open_pads():
    """The touchpads that can be read, and whether one is there that may not be."""
    pads, denied = [], False
    try:
        with open("/proc/bus/input/devices") as listing:
            events = touchpads(listing.read())
    except OSError:
        events = []
    for event in events:
        try:
            pads.append(Pad(f"/dev/input/{event}"))
        except PermissionError:
            denied = True
        except OSError:
            pass
    return pads, denied


# [cheesecake] server
class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Answer)
        self.token = secrets.token_hex(18)
        self.open, self.left = 0, time.monotonic()
        self.count, self.turn, self.reading = threading.Lock(), threading.Lock(), threading.Lock()
        self.stop = threading.Event()

    def handle_error(self, request, client_address):
        pass


class Answer(BaseHTTPRequestHandler):
    disable_nagle_algorithm = True
    # [cheesecake] a page that stopped reading must not keep the pad
    timeout = 5

    def log_message(self, *args):
        pass

    def head(self, status):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")

    def empty(self, status):
        self.head(status)
        self.end_headers()

    def do_OPTIONS(self):
        self.head(204)
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_GET(self):
        server = self.server
        url = urlsplit(self.path)
        query = parse_qs(url.query)
        with server.count:
            server.open += 1
        try:
            if query.get("token", [""])[0] != server.token:
                self.empty(403)
            elif url.path == "/stay":
                self.stream()
                while not self.gone(3):
                    self.send("")
            elif url.path == "/touches":
                self.touches(query.get("quiet") == ["1"])
            elif url.path == "/settings":
                # [cheesecake] the page shows no button for it here
                self.empty(200)
            else:
                self.empty(404)
        # [cheesecake] a page that left breaks the next write
        except OSError:
            pass
        finally:
            with server.count:
                server.open -= 1
                server.left = time.monotonic()

    def stream(self):
        self.head(200)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()

    def send(self, line):
        self.wfile.write(f"{line}\n".encode("ascii"))
        self.wfile.flush()

    def gone(self, wait):
        # [cheesecake] the page sends nothing more, so anything to read is its goodbye
        return bool(select.select([self.connection], [], [], wait)[0])

    def touches(self, quiet):
        """Sends [[id,x,y],...] each time the fingers change, until the page leaves or another one asks."""
        server = self.server
        with server.turn:
            server.stop.set()
            server.reading.acquire()
            stop = server.stop = threading.Event()
        pads = []
        try:
            pads = open_pads()[0]
            if not pads:
                return self.empty(500)
            if quiet:
                for pad in pads:
                    try:
                        pad.grab()
                    except OSError:
                        # [cheesecake] held by another program; the song still plays
                        pass
            self.stream()
            self.send("")
            by_fd = {pad.fd: pad for pad in pads}
            last, beat = "[]", time.monotonic()
            while not stop.is_set():
                ready = select.select([self.connection, *by_fd], [], [], 0.4)[0]
                if self.connection in ready:
                    break
                for fd in ready:
                    for down in by_fd[fd].read():
                        line = json.dumps(down, separators=(",", ":"))
                        if line != last:
                            last = line
                            self.send(line)
                if time.monotonic() - beat >= 0.4:
                    beat = time.monotonic()
                    self.send("")
        finally:
            for pad in pads:
                pad.close()
            server.reading.release()


def leave(server):
    """Ends the program soon after the last page let go of it."""
    while True:
        time.sleep(5)
        if server.open == 0 and time.monotonic() - server.left >= 15:
            os._exit(0)


def main():
    pads, denied = open_pads()
    if not pads:
        print(json.dumps({"denied": True}) if denied else "null", flush=True)
        return
    first = pads[0]
    ready = {"contacts": first.contacts, "width": first.width, "height": first.height}
    for pad in pads:
        pad.close()
    server = Server()
    print(json.dumps({"port": server.server_port, "token": server.token, **ready}), flush=True)
    threading.Thread(target=leave, args=(server,), daemon=True).start()
    server.serve_forever()


if __name__ == "__main__":
    main()
