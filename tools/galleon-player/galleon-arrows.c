#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/hid/IOHIDManager.h>
#include <stdio.h>
#include <stdbool.h>

// Subscribe only to the two Ctrl keys and four arrow usages of the Galleon keyboard.
static unsigned ctrl, arrows;
static const char *const command[] = {"next", "prev", "last", "first"};

static void input(void *ctx, IOReturn result, void *sender, IOHIDValueRef value) {
    if (result != kIOReturnSuccess) return;
    IOHIDElementRef element = IOHIDValueGetElement(value);
    uint32_t usage = IOHIDElementGetUsage(element);
    bool down = IOHIDValueGetIntegerValue(value) != 0;
    if (usage == 0xe0 || usage == 0xe4) {
        unsigned mask = usage == 0xe0 ? 1 : 2;
        ctrl = down ? ctrl | mask : ctrl & ~mask;
    } else if (usage >= 0x4f && usage <= 0x52) {
        unsigned index = usage - 0x4f, mask = 1u << index;
        if (down && ctrl && !(arrows & mask)) {
            puts(command[index]);
            fflush(stdout);
        }
        arrows = down ? arrows | mask : arrows & ~mask;
    }
}

static void removed(void *ctx, IOReturn result, void *sender, IOHIDDeviceRef device) {
    ctrl = arrows = 0;
}

static CFDictionaryRef pair(CFStringRef a, int x, CFStringRef b, int y) {
    CFNumberRef nx = CFNumberCreate(NULL, kCFNumberIntType, &x);
    CFNumberRef ny = CFNumberCreate(NULL, kCFNumberIntType, &y);
    const void *keys[] = {a,b}, *values[] = {nx,ny};
    CFDictionaryRef dict = CFDictionaryCreate(NULL, keys, values, 2,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CFRelease(nx); CFRelease(ny);
    return dict;
}

int main(void) {
    IOHIDManagerRef manager = IOHIDManagerCreate(NULL, kIOHIDOptionsTypeNone);
    CFDictionaryRef device = pair(CFSTR(kIOHIDVendorIDKey),6940,CFSTR(kIOHIDProductIDKey),11020);
    IOHIDManagerSetDeviceMatching(manager, device);
    CFRelease(device);
    int usages[] = {0xe0,0xe4,0x4f,0x50,0x51,0x52};
    CFMutableArrayRef filters = CFArrayCreateMutable(NULL, 6, &kCFTypeArrayCallBacks);
    for (int i = 0; i < 6; i++) {
        CFDictionaryRef filter = pair(CFSTR(kIOHIDElementUsagePageKey),7,CFSTR(kIOHIDElementUsageKey),usages[i]);
        CFArrayAppendValue(filters, filter); CFRelease(filter);
    }
    IOHIDManagerSetInputValueMatchingMultiple(manager, filters); CFRelease(filters);
    IOHIDManagerRegisterInputValueCallback(manager,input,NULL);
    IOHIDManagerRegisterDeviceRemovalCallback(manager,removed,NULL);
    IOHIDManagerScheduleWithRunLoop(manager,CFRunLoopGetCurrent(),kCFRunLoopDefaultMode);
    if (IOHIDManagerOpen(manager,kIOHIDOptionsTypeNone) != kIOReturnSuccess) {
        fputs("No se pudo abrir el teclado Corsair. Comprueba Monitorización de entrada.\n",stderr);
        return 1;
    }
    puts("ready"); fflush(stdout);
    CFRunLoopRun();
    return 0;
}
