// Test only: tries a tab change with no UIKit fade, and (LOW_VOLUME=1) a phone turned down low.
#import <AVFoundation/AVFoundation.h>
#import <UIKit/UIKit.h>
#import <objc/runtime.h>

@interface InstantTab : NSObject <UIViewControllerAnimatedTransitioning>
@end
@implementation InstantTab
- (NSTimeInterval)transitionDuration:(id<UIViewControllerContextTransitioning>)c { return 0; }
- (void)animateTransition:(id<UIViewControllerContextTransitioning>)c {
  UIView *to = [c viewForKey:UITransitionContextToViewKey];
  UIViewController *vc = [c viewControllerForKey:UITransitionContextToViewControllerKey];
  if (to) { to.frame = [c finalFrameForViewController:vc]; [c.containerView addSubview:to]; }
  [c completeTransition:YES];
}
@end

static id animator(id self, SEL _cmd, UITabBarController *t, UIViewController *from, UIViewController *to) {
  NSLog(@"ioscheck: instant tab");
  return [InstantTab new];
}
static float lowVolume(id self, SEL _cmd) { return 0.31f; }

__attribute__((constructor)) static void start(void) {
  [[NSNotificationCenter defaultCenter] addObserverForName:UIApplicationDidFinishLaunchingNotification object:nil queue:nil usingBlock:^(NSNotification *n) {}];
  if (getenv("INSTANT_TABS")) {
    Class c = NSClassFromString(@"RNSTabBarController");
    BOOL ok = class_addMethod(c, @selector(tabBarController:animationControllerForTransitionFromViewController:toViewController:), (IMP)animator, "@@:@@@");
    NSLog(@"ioscheck: tab class %@ added %d", c, ok);
  }
  if (getenv("LOW_VOLUME")) {
    Method m = class_getInstanceMethod([AVAudioSession class], @selector(outputVolume));
    method_setImplementation(m, (IMP)lowVolume);
  }
}
