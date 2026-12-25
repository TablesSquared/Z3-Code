// The music chip: runs the emulator on demand and gives its samples to the browser.
// The timing follows opl_sdl.c of Chocolate Doom, Copyright (C) 2005-2014 Simon Howard. GPL-2.0.
#include <stdint.h>
#include <string.h>

#include "opl.h"
#include "opl3.h"
#include "opl_queue.h"

#include "web.h"

#define MOST 8192

static opl_callback_queue_t *waiting;
static opl3_chip chip;
static uint64_t time_us, held_us;
static int stopped, ready;
static int16_t samples[MOST * 2];

opl_init_result_t OPL_Init(unsigned int port)
{
    (void)port;
    waiting = OPL_Queue_Create();
    OPL3_Reset(&chip, web_rate);
    ready = 1;
    return OPL_INIT_OPL3;
}

void OPL_Shutdown(void) { ready = 0; }
void OPL_SetSampleRate(unsigned int rate) { (void)rate; }
void OPL_WriteRegister(int reg, int value) { OPL3_WriteRegBuffered(&chip, reg, value); }
void OPL_Lock(void) {}
void OPL_Unlock(void) {}
void OPL_SetPaused(int paused) { stopped = paused; }
void OPL_ClearCallbacks(void) { OPL_Queue_Clear(waiting); }
void OPL_AdjustCallbacks(float factor) { OPL_Queue_AdjustCallbacks(waiting, time_us, factor); }

void OPL_SetCallback(uint64_t us, opl_callback_t callback, void *data)
{
    OPL_Queue_Push(waiting, callback, data, time_us - held_us + us);
}

void OPL_InitRegisters(int opl3)
{
    int r;
    for (r = OPL_REGS_LEVEL; r <= OPL_REGS_LEVEL + OPL_NUM_OPERATORS; ++r) OPL_WriteRegister(r, 0x3f);
    for (r = OPL_REGS_ATTACK; r <= OPL_REGS_WAVEFORM + OPL_NUM_OPERATORS; ++r) OPL_WriteRegister(r, 0);
    for (r = 1; r < OPL_REGS_LEVEL; ++r) OPL_WriteRegister(r, 0);
    OPL_WriteRegister(OPL_REG_TIMER_CTRL, 0x60);
    OPL_WriteRegister(OPL_REG_TIMER_CTRL, 0x80);
    OPL_WriteRegister(OPL_REG_WAVEFORM_ENABLE, 0x20);
    if (opl3)
    {
        OPL_WriteRegister(OPL_REG_NEW, 1);
        for (r = OPL_REGS_LEVEL; r <= OPL_REGS_LEVEL + OPL_NUM_OPERATORS; ++r)
            OPL_WriteRegister(r | 0x100, 0x3f);
        for (r = OPL_REGS_ATTACK; r <= OPL_REGS_WAVEFORM + OPL_NUM_OPERATORS; ++r)
            OPL_WriteRegister(r | 0x100, 0);
        for (r = 1; r < OPL_REGS_LEVEL; ++r) OPL_WriteRegister(r | 0x100, 0);
    }
    OPL_WriteRegister(OPL_REG_FM_MODE, 0x40);
    if (opl3) OPL_WriteRegister(OPL_REG_NEW, 1);
}

static void Pass(unsigned int count)
{
    opl_callback_t callback;
    void *data;
    uint64_t us = (uint64_t)count * OPL_SECOND / web_rate;
    time_us += us;
    if (stopped) held_us += us;
    while (!OPL_Queue_IsEmpty(waiting) && time_us >= OPL_Queue_Peek(waiting) + held_us)
    {
        if (!OPL_Queue_Pop(waiting, &callback, &data)) break;
        callback(data);
    }
}

// Pairs of 16-bit samples, left and right.
EXPORT(web_music) int16_t *web_music(unsigned int count)
{
    unsigned int done = 0;
    if (count > MOST) count = MOST;
    if (!ready)
    {
        memset(samples, 0, sizeof(samples));
        return samples;
    }
    while (done < count)
    {
        uint64_t next = count - done;
        if (!stopped && !OPL_Queue_IsEmpty(waiting))
        {
            uint64_t due = OPL_Queue_Peek(waiting) + held_us;
            uint64_t until = due <= time_us ? 0 : ((due - time_us) * web_rate + OPL_SECOND - 1) / OPL_SECOND;
            if (until < next) next = until;
        }
        // [cheesecake] rounding could otherwise stop the clock
        if (next == 0) next = 1;
        OPL3_GenerateStream(&chip, samples + done * 2, next);
        done += next;
        Pass(next);
    }
    return samples;
}
