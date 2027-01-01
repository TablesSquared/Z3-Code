// The platform layer for the browser: time, keys, mouse, picture and game state.
// GPL-2.0, like the engine.
#include <stdlib.h>

#include "d_event.h"
#include "d_main.h"
#include "doomgeneric.h"
#include "doomkeys.h"
#include "doomstat.h"
#include "i_sound.h"
#include "i_timer.h"
#include "i_video.h"
#include "m_config.h"
#include "m_controls.h"
#include "m_argv.h"

#include "web.h"

IMPORT(quit) void js_quit(void);

#define QUEUE 64

unsigned int web_rate = 48000;
// [cheesecake] never 0: the engine takes 0 as "not started"
static uint32_t now = 1;
static event_t queue[QUEUE];
static int queue_from, queue_to;
static int moved, buttons, buttons_sent;
static int drawn;
static unsigned char palette[256 * 4];
static int state[16];

extern struct color colors[256];
// [cheesecake] 0: names of saved games take the typed character
int vanilla_keyboard_mapping = 0;
extern int saveStringEnter;
extern int messageToPrint;

void DG_Init(void) {}
void DG_SleepMs(uint32_t ms) { (void)ms; }
uint32_t DG_GetTicksMs(void) { return now; }
void DG_DrawFrame(void) { drawn = 1; }
void DG_SetWindowTitle(const char *title) { (void)title; }
int DG_GetKey(int *pressed, unsigned char *key) { (void)pressed; (void)key; return 0; }
void DG_Quit(void) { js_quit(); }
unsigned int web_now(void) { return now; }

void I_InitInput(void) {}

void I_GetEvent(void)
{
    while (queue_from != queue_to)
    {
        D_PostEvent(&queue[queue_from]);
        queue_from = (queue_from + 1) % QUEUE;
    }
    if (moved != 0 || buttons != buttons_sent)
    {
        event_t event = {ev_mouse, buttons, menuactive ? 0 : moved, 0, 0};
        moved = 0;
        buttons_sent = buttons;
        D_PostEvent(&event);
    }
}

EXPORT(web_start) void web_start(unsigned int rate)
{
    static char *args[] = {"doom", "-iwad", "/doom1.wad", "-nogui", NULL};
    web_rate = rate;
    doomgeneric_Create(4, args);
    vanilla_keyboard_mapping = 0;
    // The settings file cannot hold these codes, so they are set again after it is read.
    key_right = KEY_RIGHTARROW;
    key_left = KEY_LEFTARROW;
    key_up = KEY_UPARROW;
    key_down = KEY_DOWNARROW;
    key_strafeleft = KEY_STRAFE_L;
    key_straferight = KEY_STRAFE_R;
    key_fire = KEY_FIRE;
    key_use = KEY_USE;
    key_strafe = KEY_RALT;
    key_speed = KEY_RSHIFT;
    key_prevweapon = '[';
    key_nextweapon = ']';
}

// Moves the clock on; 1 if there is a new picture.
EXPORT(web_frame) int web_frame(unsigned int ms)
{
    int before = I_GetTime();
    now += ms;
    if (I_GetTime() == before) return 0;
    drawn = 0;
    doomgeneric_Tick();
    return drawn;
}

EXPORT(web_key) void web_key(int down, int key, int typed)
{
    int next = (queue_to + 1) % QUEUE;
    if (next == queue_from) return;
    event_t event = {down ? ev_keydown : ev_keyup, key, down ? typed : 0, 0, 0};
    queue[queue_to] = event;
    queue_to = next;
}

EXPORT(web_mouse) void web_mouse(int dx, int pressed)
{
    moved += dx;
    buttons = pressed;
}

EXPORT(web_screen) void *web_screen(void) { return DG_ScreenBuffer; }

EXPORT(web_palette) unsigned char *web_palette(void)
{
    for (int i = 0; i < 256; i++)
    {
        palette[i * 4] = colors[i].r;
        palette[i * 4 + 1] = colors[i].g;
        palette[i * 4 + 2] = colors[i].b;
        palette[i * 4 + 3] = 255;
    }
    return palette;
}

EXPORT(web_state) int *web_state(void)
{
    player_t *me = &players[consoleplayer];
    int playing = gamestate == GS_LEVEL && usergame && !demoplayback;
    state[0] = playing;
    state[1] = menuactive || messageToPrint;
    state[2] = paused;
    state[3] = saveStringEnter;
    state[4] = gameepisode;
    state[5] = gamemap;
    state[6] = me->killcount;
    state[7] = me->itemcount;
    state[8] = me->secretcount;
    state[9] = me->health;
    state[10] = leveltime;
    state[11] = gamestate;
    state[12] = me->cheats;
    return state;
}

EXPORT(web_settings) void web_settings(void) { M_SaveDefaults(); }
