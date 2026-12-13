-keepattributes Signature, InnerClasses, EnclosingMethod, *Annotation*
-keep,includedescriptorclasses class com.example.mdmpoc.**$$serializer { *; }
-keepclassmembers class com.example.mdmpoc.** {
    *** Companion;
}
-keepclasseswithmembers class com.example.mdmpoc.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-dontwarn okhttp3.**
-dontwarn retrofit2.**

-dontwarn com.google.errorprone.annotations.**
