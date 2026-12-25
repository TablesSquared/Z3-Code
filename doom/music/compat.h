// What the music files of Chocolate Doom expect and the older engine does not have. GPL-2.0.
#ifndef DOOM_COMPAT_H
#define DOOM_COMPAT_H

#include <stdio.h>
#include <stdlib.h>

#define PACKED_STRUCT(...) struct __VA_ARGS__ __attribute__((packed))
#define SDL_SwapBE16(x) __builtin_bswap16(x)
#define SDL_SwapBE32(x) __builtin_bswap32(x)
#define I_Realloc realloc
#define M_fopen fopen
#define M_remove remove

typedef enum
{
    opl_doom1_1_666,
    opl_doom2_1_666,
    opl_doom_1_9
} opl_driver_ver_t;

#endif
