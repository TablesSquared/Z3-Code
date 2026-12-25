// Hands the game's sound effects to the browser as they are in the data file.
// GPL-2.0, like the engine.
#include <stdio.h>
#include <string.h>

#include "doomtype.h"
#include "i_sound.h"
#include "m_misc.h"
#include "w_wad.h"
#include "z_zone.h"

#include "web.h"

IMPORT(sound_start)
void js_sound_start(int channel, int lump, const void *data, int length, int rate, int volume, int side);
IMPORT(sound_set) void js_sound_set(int channel, int volume, int side);
IMPORT(sound_stop) void js_sound_stop(int channel);

#define CHANNELS 16

// Settings the engine saves but only its desktop sound code uses.
int use_libsamplerate = 0;
float libsamplerate_scale = 0.65f;

static boolean prefixed;
static unsigned int ends[CHANNELS];

static int Lump(sfxinfo_t *sfx)
{
    char name[9];
    if (sfx->link != NULL) sfx = sfx->link;
    M_snprintf(name, sizeof(name), prefixed ? "ds%s" : "%s", sfx->name);
    return W_CheckNumForName(name);
}

static boolean Init(boolean use_sfx_prefix)
{
    prefixed = use_sfx_prefix;
    return true;
}

static void Nothing(void) {}

static boolean Playing(int channel)
{
    return channel >= 0 && channel < CHANNELS && web_now() < ends[channel];
}

static void Set(int channel, int volume, int side)
{
    if (Playing(channel)) js_sound_set(channel, volume, side);
}

static void Stop(int channel)
{
    if (!Playing(channel)) return;
    ends[channel] = 0;
    js_sound_stop(channel);
}

static int Start(sfxinfo_t *sfx, int channel, int volume, int side)
{
    int lump = sfx->lumpnum;
    if (channel < 0 || channel >= CHANNELS || lump < 0) return -1;
    int size = W_LumpLength(lump);
    byte *data = W_CacheLumpNum(lump, PU_STATIC);
    int rate = size < 8 ? 0 : data[2] | data[3] << 8;
    unsigned int length =
        size < 8 ? 0 : data[4] | data[5] << 8 | data[6] << 16 | (unsigned int)data[7] << 24;
    int fine = rate > 0 && data[0] == 3 && data[1] == 0 && length > 48 && length <= (unsigned int)size - 8;
    if (fine)
    {
        // the original skips the first and last 16 bytes
        js_sound_start(channel, lump, data + 16, length - 32, rate, volume, side);
        ends[channel] = web_now() + (length - 32) * 1000 / rate;
    }
    W_ReleaseLumpNum(lump);
    return fine ? channel : -1;
}

static void Precache(sfxinfo_t *sounds, int count)
{
    (void)sounds;
    (void)count;
}

static snddevice_t devices[] = {SNDDEVICE_SB, SNDDEVICE_PAS, SNDDEVICE_GUS, SNDDEVICE_WAVEBLASTER,
                                SNDDEVICE_SOUNDCANVAS, SNDDEVICE_AWE32};

sound_module_t DG_sound_module = {
    devices, arrlen(devices), Init, Nothing, Lump, Nothing, Set, Start, Stop, Playing, Precache,
};
