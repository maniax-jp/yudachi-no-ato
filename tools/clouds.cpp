// Pre-integrate a sunlit cumulus field in km. +v faces zenith, u=.5 faces down the street.
// Output (opacity, single + forward scatter, skylight) for the runtime sky shader.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>
using namespace std;
constexpr float pi = 3.14159265f;
struct Vec {
    float x,y,z;
    Vec operator+(Vec b) const {return {x+b.x,y+b.y,z+b.z};}
    Vec operator*(float b) const {return {x*b,y*b,z*b};}
};
inline float mix(float a,float b,float t){return a+(b-a)*t;}
inline float sat(float a){return min(max(a,0.f),1.f);}
inline float smooth(float a){return a*a*(3-2*a);}
static float table[64*64*64];
inline float value(int x,int y,int z){return table[(x&63) + ((y&63)<<6) + ((z&63)<<12)];}
float noise(Vec p){
    int x=floor(p.x),y=floor(p.y),z=floor(p.z);
    float a=smooth(p.x-x),b=smooth(p.y-y),c=smooth(p.z-z);
    auto row=[&](int j,int k){return mix(value(x,j,k),value(x+1,j,k),a);};
    return mix(mix(row(y,z),row(y+1,z),b),mix(row(y,z+1),row(y+1,z+1),b),c);
}
struct Billow {Vec center; float w,h;};
vector<Billow> billows;
float density(Vec p,bool high){
    if(p.y<.58f || p.y>5.5f) return 0;
    float f=2;
    for(const auto& b:billows){
        Vec d=p+b.center;
        f=min(f,(d.x*d.x+d.z*d.z)*b.w + (d.y*d.y)*b.h);
    }
    if(f>1.8f)return 0;
    float vol=.50f*(1.f-f);
    // Fractal erosion of the individual cloud towers.
    Vec q=p*2.18f;
    vol+= .39f*noise(q);
    if(vol<-.29f)return 0;
    q=q*2.14f+Vec{4,15,7};vol+= .21f*noise(q);
    q=q*2.08f+Vec{3,7,3};vol+= .106f*noise(q);
    if(high && vol>-.1f && vol<.50f){
        q=q*2.17f;vol+= .057f*noise(q);
        q=q*2.03f;vol+= .033f*noise(q);
        vol+= .017f*noise(q*2.2f);
    }
    return sat(vol*3.2f)*sat((p.y-.58f)*3.f);
}
array<unsigned char,3> integrate(Vec dir,float jitter){
    Vec sun={.315f,.145f,-.938f};
    float t=max(2.f,.58f/dir.y)+.055f*jitter, end=min(18.f,5.5f/dir.y);
    float trans=1, sunlit=0, sky=0;
    while(t<end && trans>.006f){
        Vec p=dir*t;
        float d=density(p,true);
        float step=.031f+.0027f*t;
        if(d>.00001f){
            float w=trans*(1.f-exp(-d*step*16.f));
            float od=0, height=.036f;
            for(int i=0;i<7 && od<1.7f;i++){
                od+=height*density(p+sun*height,false);
                height*=1.86f;
            }
            float hemi=.32f*density(p+Vec{0,.21f,0},false)+.68f*density(p+Vec{0,.68f,0},false);
            float scatter=.78f*exp(-od*9.1f)+.22f*exp(-od*1.6f);
            sunlit+=w*scatter;
            sky+=w*(.60f*exp(-hemi*2.f)+.40f*sat((p.y-.65f)*.4f));
            trans-=w;
        }
        t+=step*(d<.00001f?1.72f:1.f);
    }
    auto pack=[](float f){return (unsigned char)roundf(sat(f)*255.f);};
    return {pack(1-trans),pack(sqrt(sunlit)),pack(sky)};
}
int main(int argc,char**argv){
    int w=argc>1?atoi(argv[1]):4096,h=w/4;
    vector<array<unsigned char,3>> data(w*h);
    mt19937 r(3728);
    auto rnd=[&](){return r()*(1.f/4294967296.f);};
    for(float& n:table)n=2*rnd()-1;
    auto cell=[](float x,float y,float z,float width,float height){
        billows.push_back({{-x,-y,-z},1/(width*width),1/(height*height)});
    };
    cell(-1.64f,1.49f,-7.3f,1.62f,1.4f);
    cell(-1.25f,2.49f,-7.45f,.95f,.97f);
    cell(-.6f,1.79f,-7.39f,.82f,.8f);
    cell(-3.5f,1.1f,-6.8f,1.97f,.86f);
    cell(.05f,.95f,-8.46f,1.72f,.55f);
    cell(2.76f,1.34f,-8.4f,1.18f,.96f);
    cell(4.6f,1.41f,-8.9f,1.84f,1.5f);
    for(int i=0;i<23;i++){
        float a=.72f+i*.22f,dist=5+6*rnd(),sz=.67f+1.65f*rnd();
        cell(sin(a)*dist,.85f+.67f*sz,-cos(a)*dist,sz*1.4f,sz);
    }
    for(int i=0;i<18;i++){
        float a=i*.35f;
        cell(sin(a)*14.f,1.f,-cos(a)*14.f,3.8f,.54f+1.14f*rnd());
    }
    for(int i=0;i<7;i++){
        float a=i*.95f,dist=1.5f+4.2f*rnd();
        cell(sin(a)*dist,4.f,-cos(a)*dist,.95f+1.65f*rnd(),.22f+.35f*rnd());
    }
    #pragma omp parallel for schedule(dynamic,2)
    for(int j=0;j<h;j++){
        float b=(h-j-.5f)*pi/(2*h);
        mt19937 row(111+j);
        for(int i=0;i<w;i++){
            float a=((i+.5f)/w-.5f)*2*pi;
            Vec dir{sin(a)*cos(b),sin(b),-cos(a)*cos(b)};
            data[j*w+i]=integrate(dir,(row()&65535)/65536.f);
        }
    }
    fwrite(data.data(),3,w*h,stdout);
}
