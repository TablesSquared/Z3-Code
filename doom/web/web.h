#ifndef DOOM_WEB_H
#define DOOM_WEB_H

#define IMPORT(name) __attribute__((import_module("doom"), import_name(#name)))
#define EXPORT(name) __attribute__((export_name(#name)))

extern unsigned int web_rate;
unsigned int web_now(void);

#endif
