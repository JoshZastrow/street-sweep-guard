import AppKit
import ImageIO
let gif=CGImageDestinationCreateWithURL(URL(fileURLWithPath:"docs/setup.gif") as CFURL,"com.compuserve.gif" as CFString,3,nil)!
CGImageDestinationSetProperties(gif,[kCGImagePropertyGIFDictionary:[kCGImagePropertyGIFLoopCount:0]] as CFDictionary)
func color(_ rgb:Int)->NSColor{NSColor(srgbRed:CGFloat(rgb>>16)/255,green:CGFloat((rgb>>8)&255)/255,blue:CGFloat(rgb&255)/255,alpha:1)}
let pine=color(0x124b39), berry=color(0xa22c30), oat=color(0xf6efdf), ink=color(0x283d34)
func frame(_ i:Int,_ title:String,_ lines:[String],_ cards:[String]){
let b=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:540,pixelsHigh:740,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:b)
func box(_ x:Int,_ y:Int,_ w:Int,_ h:Int,_ r:CGFloat,_ c:NSColor){c.setFill();NSBezierPath(roundedRect:CGRect(x:x,y:740-y-h,width:w,height:h),xRadius:r,yRadius:r).fill()}
func label(_ s:String,_ x:Int,_ y:Int,_ size:CGFloat,_ c:NSColor,_ bold:Bool=false){
var z=size
while true{
let str=NSAttributedString(string:s,attributes:[.font:bold ? NSFont.boldSystemFont(ofSize:z):NSFont.systemFont(ofSize:z),.foregroundColor:c])
if str.size().width<=CGFloat(540-x-32){str.draw(at:CGPoint(x:CGFloat(x),y:CGFloat(740-y)-str.size().height));break};z-=1
}}
box(0,0,540,740,0,oat)
label("STREET SWEEP GUARD",34,36,19,pine,true)
label("✦  ✦  ✦",405,30,25,berry)
for k in 0..<3{box(34+k*161,92,150,7,3,k<=i ? berry:color(0xd9cdb9))}
label("STEP  \(i+1)  OF  3",34,142,19,berry,true)
label(title,34,183,40,pine,true)
for (k,l) in lines.enumerated(){label(l,34,263+k*39,26,ink)}
for (k,l) in cards.enumerated(){
let y=428+k*102
box(32,y,476,85,19,color(0xfffaf1))
box(50,y+32,20,20,10,berry)
label(l,88,y+26,25,pine,true)
}
label("SAN FRANCISCO     /     iOS 26.3+",34,678,17,pine,true)
NSGraphicsContext.current=nil
CGImageDestinationAddImage(gif,b.cgImage!,[kCGImagePropertyGIFDictionary:[kCGImagePropertyGIFDelayTime:8]] as CFDictionary)
}
frame(0,"Add the Shortcut",["Install Scriptable. Open it once.","Open the Street Sweep Guard link.","The street data is included."],["App Store → Scriptable","iCloud → Add Shortcut"])
frame(1,"Run the test",["Run Street Sweep Guard once.","Allow location and Reminders.","Check Reminders in two minutes."],["Scriptable → Always Allow","TEST · Street Sweep Guard"])
frame(2,"Set up CarPlay",["iOS 27: Tap Edit. Expand Disconnected.","Turn on Enabled.","iOS 26: Add a CarPlay automation."],["Disconnects → Run Immediately","Street Sweep Guard"])
assert(CGImageDestinationFinalize(gif))
