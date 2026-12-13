import{M as re,V as L,a as S,C as D,B as ae,F as k,b as E,c as oe,d as U,D as ne,R as se,e as ce,L as le,f as de,S as Y,g as fe,h as ue}from"./aquascape-Cy4-u17r.js";import"./preload-helper-PPVm8Dsz.js";const ve=`

// A stack of uint32 indices can can store the indices for
// a perfectly balanced tree with a depth up to 31. Lower stack
// depth gets higher performance.
//
// However not all trees are balanced. Best value to set this to
// is the trees max depth.
#ifndef BVH_STACK_DEPTH
#define BVH_STACK_DEPTH 60
#endif

#ifndef INFINITY
#define INFINITY 1e20
#endif

// Utilities
uvec4 uTexelFetch1D( usampler2D tex, uint index ) {

	uint width = uint( textureSize( tex, 0 ).x );
	uvec2 uv;
	uv.x = index % width;
	uv.y = index / width;

	return texelFetch( tex, ivec2( uv ), 0 );

}

ivec4 iTexelFetch1D( isampler2D tex, uint index ) {

	uint width = uint( textureSize( tex, 0 ).x );
	uvec2 uv;
	uv.x = index % width;
	uv.y = index / width;

	return texelFetch( tex, ivec2( uv ), 0 );

}

vec4 texelFetch1D( sampler2D tex, uint index ) {

	uint width = uint( textureSize( tex, 0 ).x );
	uvec2 uv;
	uv.x = index % width;
	uv.y = index / width;

	return texelFetch( tex, ivec2( uv ), 0 );

}

vec4 textureSampleBarycoord( sampler2D tex, vec3 barycoord, uvec3 faceIndices ) {

	return
		barycoord.x * texelFetch1D( tex, faceIndices.x ) +
		barycoord.y * texelFetch1D( tex, faceIndices.y ) +
		barycoord.z * texelFetch1D( tex, faceIndices.z );

}

void ndcToCameraRay(
	vec2 coord, mat4 cameraWorld, mat4 invProjectionMatrix,
	out vec3 rayOrigin, out vec3 rayDirection
) {

	// get camera look direction and near plane for camera clipping
	vec4 lookDirection = cameraWorld * vec4( 0.0, 0.0, - 1.0, 0.0 );
	vec4 nearVector = invProjectionMatrix * vec4( 0.0, 0.0, - 1.0, 1.0 );
	float near = abs( nearVector.z / nearVector.w );

	// get the camera direction and position from camera matrices
	vec4 origin = cameraWorld * vec4( 0.0, 0.0, 0.0, 1.0 );
	vec4 direction = invProjectionMatrix * vec4( coord, 0.5, 1.0 );
	direction /= direction.w;
	direction = cameraWorld * direction - origin;

	// slide the origin along the ray until it sits at the near clip plane position
	origin.xyz += direction.xyz * near / dot( direction, lookDirection );

	rayOrigin = origin.xyz;
	rayDirection = direction.xyz;

}
`,me=`

#ifndef TRI_INTERSECT_EPSILON
#define TRI_INTERSECT_EPSILON 1e-5
#endif

// Raycasting
bool intersectsBounds( vec3 rayOrigin, vec3 rayDirection, vec3 boundsMin, vec3 boundsMax, out float dist ) {

	// https://www.reddit.com/r/opengl/comments/8ntzz5/fast_glsl_ray_box_intersection/
	// https://tavianator.com/2011/ray_box.html
	vec3 invDir = 1.0 / rayDirection;

	// find intersection distances for each plane
	vec3 tMinPlane = invDir * ( boundsMin - rayOrigin );
	vec3 tMaxPlane = invDir * ( boundsMax - rayOrigin );

	// get the min and max distances from each intersection
	vec3 tMinHit = min( tMaxPlane, tMinPlane );
	vec3 tMaxHit = max( tMaxPlane, tMinPlane );

	// get the furthest hit distance
	vec2 t = max( tMinHit.xx, tMinHit.yz );
	float t0 = max( t.x, t.y );

	// get the minimum hit distance
	t = min( tMaxHit.xx, tMaxHit.yz );
	float t1 = min( t.x, t.y );

	// set distance to 0.0 if the ray starts inside the box
	dist = max( t0, 0.0 );

	return t1 >= dist;

}

bool intersectsTriangle(
	vec3 rayOrigin, vec3 rayDirection, vec3 a, vec3 b, vec3 c,
	out vec3 barycoord, out vec3 norm, out float dist, out float side
) {

	// https://stackoverflow.com/questions/42740765/intersection-between-line-and-triangle-in-3d
	vec3 edge1 = b - a;
	vec3 edge2 = c - a;
	norm = cross( edge1, edge2 );

	float det = - dot( rayDirection, norm );
	float invdet = 1.0 / det;

	vec3 AO = rayOrigin - a;
	vec3 DAO = cross( AO, rayDirection );

	vec4 uvt;
	uvt.x = dot( edge2, DAO ) * invdet;
	uvt.y = - dot( edge1, DAO ) * invdet;
	uvt.z = dot( AO, norm ) * invdet;
	uvt.w = 1.0 - uvt.x - uvt.y;

	// set the hit information
	barycoord = uvt.wxy; // arranged in A, B, C order
	dist = uvt.z;
	side = sign( det );
	norm = side * normalize( norm );

	// add an epsilon to avoid misses between triangles
	uvt += vec4( TRI_INTERSECT_EPSILON );

	return all( greaterThanEqual( uvt, vec4( 0.0 ) ) );

}

bool intersectTriangles(
	// geometry info and triangle range
	sampler2D positionAttr, usampler2D indexAttr, uint offset, uint count,

	// ray
	vec3 rayOrigin, vec3 rayDirection,

	// outputs
	inout float minDistance, inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
	inout float side, inout float dist
) {

	bool found = false;
	vec3 localBarycoord, localNormal;
	float localDist, localSide;
	for ( uint i = offset, l = offset + count; i < l; i ++ ) {

		uvec3 indices = uTexelFetch1D( indexAttr, i ).xyz;
		vec3 a = texelFetch1D( positionAttr, indices.x ).rgb;
		vec3 b = texelFetch1D( positionAttr, indices.y ).rgb;
		vec3 c = texelFetch1D( positionAttr, indices.z ).rgb;

		if (
			intersectsTriangle( rayOrigin, rayDirection, a, b, c, localBarycoord, localNormal, localDist, localSide )
			&& localDist < minDistance
		) {

			found = true;
			minDistance = localDist;

			faceIndices = uvec4( indices.xyz, i );
			faceNormal = localNormal;

			side = localSide;
			barycoord = localBarycoord;
			dist = localDist;

		}

	}

	return found;

}

bool intersectsBVHNodeBounds( vec3 rayOrigin, vec3 rayDirection, sampler2D bvhBounds, uint currNodeIndex, out float dist ) {

	uint cni2 = currNodeIndex * 2u;
	vec3 boundsMin = texelFetch1D( bvhBounds, cni2 ).xyz;
	vec3 boundsMax = texelFetch1D( bvhBounds, cni2 + 1u ).xyz;
	return intersectsBounds( rayOrigin, rayDirection, boundsMin, boundsMax, dist );

}

// use a macro to hide the fact that we need to expand the struct into separate fields
#define	bvhIntersectFirstHit(		bvh,		rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist	)	_bvhIntersectFirstHit(		bvh.position, bvh.index, bvh.bvhBounds, bvh.bvhContents,		rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist	)

bool _bvhIntersectFirstHit(
	// bvh info
	sampler2D bvh_position, usampler2D bvh_index, sampler2D bvh_bvhBounds, usampler2D bvh_bvhContents,

	// ray
	vec3 rayOrigin, vec3 rayDirection,

	// output variables split into separate variables due to output precision
	inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
	inout float side, inout float dist
) {

	// stack needs to be twice as long as the deepest tree we expect because
	// we push both the left and right child onto the stack every traversal
	int pointer = 0;
	uint stack[ BVH_STACK_DEPTH ];
	stack[ 0 ] = 0u;

	float triangleDistance = INFINITY;
	bool found = false;
	while ( pointer > - 1 && pointer < BVH_STACK_DEPTH ) {

		uint currNodeIndex = stack[ pointer ];
		pointer --;

		// check if we intersect the current bounds
		float boundsHitDistance;
		if (
			! intersectsBVHNodeBounds( rayOrigin, rayDirection, bvh_bvhBounds, currNodeIndex, boundsHitDistance )
			|| boundsHitDistance > triangleDistance
		) {

			continue;

		}

		uvec2 boundsInfo = uTexelFetch1D( bvh_bvhContents, currNodeIndex ).xy;
		bool isLeaf = bool( boundsInfo.x & 0xffff0000u );

		if ( isLeaf ) {

			uint count = boundsInfo.x & 0x0000ffffu;
			uint offset = boundsInfo.y;

			found = intersectTriangles(
				bvh_position, bvh_index, offset, count,
				rayOrigin, rayDirection, triangleDistance,
				faceIndices, faceNormal, barycoord, side, dist
			) || found;

		} else {

			uint leftIndex = currNodeIndex + 1u;
			uint splitAxis = boundsInfo.x & 0x0000ffffu;
			uint rightIndex = currNodeIndex + boundsInfo.y;

			bool leftToRight = rayDirection[ splitAxis ] >= 0.0;
			uint c1 = leftToRight ? leftIndex : rightIndex;
			uint c2 = leftToRight ? rightIndex : leftIndex;

			// set c2 in the stack so we traverse it later. We need to keep track of a pointer in
			// the stack while we traverse. The second pointer added is the one that will be
			// traversed first
			pointer ++;
			stack[ pointer ] = c2;

			pointer ++;
			stack[ pointer ] = c1;

		}

	}

	return found;

}
`,he=`
struct BVH {

	usampler2D index;
	sampler2D position;

	sampler2D bvhBounds;
	usampler2D bvhContents;

};
`,xe=he,ye=`
	${ve}
	${me}
`;function ge({scene:h,surface:x,glass:z,fish:H,tetra:I,wood:j,rockMap:G,rockDetail:K,rockTint:X,aquariumLight:P,waterY:$,heightfield:Z,fieldSize:_}){h.updateMatrixWorld(!0);const R=[],M=[],b=new re,c=new L,T=[],p=[],l=new L,d=new S,g=new S,f=new D;h.traverse(e=>{if(e.userData.rayIgnore||!e.isMesh||e===x||e.material===z||e.material.transparent||e.parent!==h||e.position.y<0||e.count>3e3)return;const t=e.geometry,a=t.attributes.position,r=t.index,i=e.isInstancedMesh?e.count:1;for(let n=0;n<i;n++){if(d.copy(e.matrixWorld),f.copy(e.material.color||new D(1,1,1)),e.isInstancedMesh&&(e.getMatrixAt(n,g),d.multiply(g),e.instanceColor)){const o=new D;e.getColorAt(n,o),f.multiply(o)}b.getNormalMatrix(d),e.userData.deformableLeaves&&R.push({object:e,instance:n,start:T.length/3,count:r?r.count:a.count,version:a.version});for(let o=0;o<(r?r.count:a.count);o++){const v=r?r.getX(o):o;if(l.fromBufferAttribute(a,v).applyMatrix4(d),T.push(l.x,l.y,l.z),e.userData.leafSurface||e.userData.rockSurface||e.userData.substrateSurface?(c.fromBufferAttribute(t.attributes.normal,v).applyNormalMatrix(b),M.push(c.x,c.y,c.z,e.userData.substrateSurface?3:e.userData.rockSurface?2:1)):M.push(0,0,0,0),e.userData.rockSurface)p.push(t.attributes.uv.getX(v),t.attributes.uv.getY(v),0);else if(t.attributes.color){const B=new D().fromBufferAttribute(t.attributes.color,v);p.push(f.r*B.r,f.g*B.g,f.b*B.b)}else p.push(f.r,f.g,f.b)}}});const s=new ae;s.setAttribute("position",new k(T,3)),s.setAttribute("color",new k(p,3)),s.setAttribute("leafNormal",new k(M,4));const F=new E(s,{targetLeafSize:8}),u=new oe;u.updateFrom(F);const m=new Float32Array(E.serialize(F,{cloneBuffers:!1}).roots[0]);function J(){const e=u.bvhBounds.image.data;for(let i=0;i<m.length;i+=8)e[i]=m[i],e[i+1]=m[i+1],e[i+2]=m[i+2],e[i+4]=m[i+3],e[i+5]=m[i+4],e[i+6]=m[i+5];u.bvhBounds.needsUpdate=!0;const t=s.attributes.position.array,a=u.position.image.data,r=a.length/u.position.image.width/u.position.image.height;for(let i=0,n=0;i<t.length;i+=3,n+=r)a[n]=t[i],a[n+1]=t[i+1],a[n+2]=t[i+2];u.position.needsUpdate=!0}const A=new U;A.updateFrom(s.attributes.color);const w=new U;w.updateFrom(s.attributes.leafNormal);const O=H.map(()=>new S),V=new Float32Array(H.length),y=new ne(Z,_,_,se,ce);y.minFilter=y.magFilter=le,y.needsUpdate=!0;const Q={rockMap:{value:G},rockDetail:{value:K},rockTint:{value:X},leafNormals:{value:w},fishPose:{value:V},fishInv:{value:O},fishBVH:{value:I.gpu},fishUV:{value:I.uv},fishMap:{value:I.map},heightfield:{value:y},bvh:{value:u},vertexColors:{value:A},wood:{value:j},waterY:{value:$},lampPosition:{value:P.emitterPosition},lampHalfSize:{value:P.emitterHalfSize}},ee=`
 precision highp isampler2D;precision highp usampler2D;
 ${xe}
 ${ye.replace("float triangleDistance = INFINITY;","float triangleDistance = dist;")}
 uniform sampler2D heightfield,leafNormals,rockMap,rockDetail;
 uniform vec3 lampPosition,rockTint;uniform vec2 lampHalfSize;
 uniform sampler2D fishUV,fishMap;uniform BVH fishBVH;uniform mat4 fishInv[38];uniform float fishPose[38];
 uniform BVH bvh;uniform sampler2D vertexColors,wood;uniform float waterY,isGlass;
 varying vec3 worldPosition,worldNormal;
 vec2 intersectCube(vec3 origin,vec3 ray,vec3 cubeMin,vec3 cubeMax){vec3 tMin=(cubeMin-origin)/ray;vec3 tMax=(cubeMax-origin)/ray;vec3 t1=min(tMin,tMax),t2=max(tMin,tMax);return vec2(max(max(t1.x,t1.y),t1.z),min(min(t2.x,t2.y),t2.z));}
 vec2 grainHash(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
 vec3 stoneNormal(uvec4 ids,vec3 n,vec2 encoded){
  vec3 a=texelFetch1D(bvh.position,ids.x).xyz,b=texelFetch1D(bvh.position,ids.y).xyz,c=texelFetch1D(bvh.position,ids.z).xyz;
  vec2 ua=texelFetch1D(vertexColors,ids.x).xy,ub=texelFetch1D(vertexColors,ids.y).xy,uc=texelFetch1D(vertexColors,ids.z).xy;
  vec2 du=ub-ua,dv=uc-ua;float det=du.x*dv.y-du.y*dv.x;
  if(abs(det)<.0000001)return n;
  vec3 tangent=((b-a)*dv.y-(c-a)*du.y)/det;
  vec3 bitangent=(-(b-a)*dv.x+(c-a)*du.x)/det;
  tangent-=n*dot(tangent,n);if(dot(tangent,tangent)<.0000001)return n;
  tangent=normalize(tangent);
  vec3 basisB=normalize(cross(n,tangent));basisB*=dot(basisB,bitangent)<0.?-1.:1.;
  vec2 xy=(encoded*2.-1.)*.85;
  return normalize(tangent*xy.x+basisB*xy.y+n*sqrt(max(.001,1.-dot(xy,xy))));
 }
 vec3 sceneRay(vec3 origin,vec3 ray,bool coarseFish){
  uvec4 indices=uvec4(0);vec3 normal=vec3(0.),bary=vec3(0.);float side=1.,dist=1.e20;
  bool hit=bvhIntersectFirstHit(bvh,origin,ray,indices,normal,bary,side,dist);
  bool leafHit=false,stoneHit=false,soilHit=false,neon=false;vec3 base=vec3(0.);float roughness=.8,occlusion=1.;
  if(hit)base=texelFetch1D(vertexColors,indices.x).rgb*bary.x+texelFetch1D(vertexColors,indices.y).rgb*bary.y+texelFetch1D(vertexColors,indices.z).rgb*bary.z;
  if(hit){
   vec4 n0=texelFetch1D(leafNormals,indices.x);
   if(n0.w>.5){leafHit=n0.w<1.5;stoneHit=n0.w>1.5&&n0.w<2.5;soilHit=n0.w>2.5;
    vec2 rockUV=base.xy;
    if(stoneHit)base=texture2D(rockMap,rockUV).rgb*rockTint;
    vec3 smoothNormal=n0.xyz*bary.x+texelFetch1D(leafNormals,indices.y).xyz*bary.y+texelFetch1D(leafNormals,indices.z).xyz*bary.z;
    if(dot(smoothNormal,smoothNormal)>.00001)normal=normalize(smoothNormal);
    if(stoneHit){
     vec4 detail=texture2D(rockDetail,rockUV);
     normal=stoneNormal(indices,normal,detail.rg);roughness=clamp(detail.b*.76,.26,.88);occlusion=mix(.3,1.,detail.a);
    }
   }
  }
  // Only rays inside a fish's conservative bound traverse the shared local mesh.
  for(int i=0;i<38;i++){
   vec3 ro=(fishInv[i]*vec4(origin,1.)).xyz,rd=(fishInv[i]*vec4(ray,0.)).xyz;
   float a=dot(rd,rd),b=dot(ro,rd),c=dot(ro,ro)-.205*.205,d=b*b-a*c;
   if(d<0.)continue;
   float nearT=(-b-sqrt(d))/a,farT=(-b+sqrt(d))/a;
   if(farT<0.||nearT>dist)continue;
   if(coarseFish){
    // Water reflections use a broad silhouette, without eyes, scales or fin triangles.
    vec3 radii=vec3(.17,.052,.034),sr=ro/radii,sd=rd/radii;
    float aa=dot(sd,sd),bb=dot(sr,sd),cc=dot(sr,sr)-1.,dd=bb*bb-aa*cc;
    if(dd>0.){
     float t=(-bb-sqrt(dd))/aa;
     if(t>.001&&t<dist){
      vec3 fp=ro+rd*t;dist=t;hit=true;leafHit=false;stoneHit=false;soilHit=false;occlusion=1.;roughness=.4;
      float stripe=exp(-pow((fp.y-.012)/.023,2.));
      base=mix(vec3(.22,.12,.14),vec3(.025,.32,.48),stripe);
      base=mix(base,vec3(.48,.025,.04),(1.-smoothstep(-.1,.03,fp.x))*(1.-stripe)*.65);
      normal=normalize(transpose(mat3(fishInv[i]))*(fp/(radii*radii)));neon=false;
     }
    }
    continue;
   }
   float offset=max(0.,nearT);
   vec3 atlasOrigin=ro+vec3(fishPose[i],0.,0.);
   for(int layer=0;layer<4;layer++){
    uvec4 fi=uvec4(0);vec3 fn=vec3(0.),fb=vec3(0.);float fs=1.,ft=min(dist,farT)-offset;
    if(ft<=0.)break;
    bool found=bvhIntersectFirstHit(fishBVH,atlasOrigin+rd*offset,rd,fi,fn,fb,fs,ft);
    if(!found||ft+offset>=min(dist,farT))break;
    vec2 uv=texelFetch1D(fishUV,fi.x).xy*fb.x+texelFetch1D(fishUV,fi.y).xy*fb.y+texelFetch1D(fishUV,fi.z).xy*fb.z;
    vec4 tex=texture2D(fishMap,uv);
    if(tex.a<.25){offset+=ft+.0001;continue;}
    dist=ft+offset;hit=true;leafHit=false;stoneHit=false;soilHit=false;occlusion=1.;roughness=.4;base=tex.rgb;neon=base.b>base.r+.08&&base.g>base.r+.035;
    normal=normalize(transpose(mat3(fishInv[i]))*fn);break;
   }
  }
  float lampT=(lampPosition.y-origin.y)/ray.y;
  vec3 lampHit=origin+ray*lampT;
  if(lampT>.001&&lampT<dist&&abs(lampHit.x-lampPosition.x)<lampHalfSize.x&&abs(lampHit.z-lampPosition.z)<lampHalfSize.y)return vec3(5.,5.2,4.9);
  if(hit){
   vec3 p=origin+ray*dist;
   if(soilHit){
    // Small rounded aquasoil grains remain visible through glass without 8,000 ray meshes.
    vec2 q=p.xz*56.,cell=floor(q),local=fract(q),delta=vec2(0.);float nearest=10.,variation=0.;
    for(int gy=-1;gy<=1;gy++)for(int gx=-1;gx<=1;gx++){
     vec2 offset=vec2(float(gx),float(gy)),seed=grainHash(cell+offset);
     vec2 v=offset+.18+.64*seed-local;float d=dot(v,v);
     if(d<nearest){nearest=d;delta=-v;variation=seed.x;}
    }
    float grain=1.-smoothstep(.24,.47,sqrt(nearest));
    base*=mix(.30,.80+variation*.48,grain);
    normal=normalize(normal+vec3(delta.x,0.,delta.y)*grain*1.15);
    occlusion=.65+.35*grain;
   }
   // Nearest point on the long LED gives broad illumination instead of a central hot spot.
   vec3 lightPoint=lampPosition+vec3(clamp(p.x-lampPosition.x,-lampHalfSize.x*.9,lampHalfSize.x*.9),0.,0.);
   vec3 toLight=lightPoint-p;vec3 L=normalize(toLight);vec3 V=-ray;
   if(dot(normal,V)<0.)normal=-normal;
   vec3 H=normalize(L+V);float angle=clamp(dot(normal,H),0.,1.);
   if(neon){
    // Structural-color approximation: stripe hue shifts with incidence/view angle.
    float shift=pow(1.-angle,.65);
    base=shift<.52?mix(vec3(.015,.55,.44),vec3(.015,.17,.95),shift/.52):mix(vec3(.015,.17,.95),vec3(.40,.035,.85),(shift-.52)/.48);
   }
   float attenuation=8./(3.+dot(toLight,toLight));
   float facing=dot(normal,L);
   float diffuse=.20*occlusion+1.8*max(facing,0.)*attenuation;
   if(leafHit){
    // Thin-leaf lighting approximation: softer front/back contrast, no extra rays.
    float backlight=pow(max(dot(-L,V),0.),3.);
    diffuse=.22+(1.20*max(facing,0.)+.32*max(-facing,0.)+.17*backlight)*attenuation;
   }
   float specular=pow(max(dot(normal,H),0.),neon?65.:stoneHit?mix(80.,12.,roughness):30.)*attenuation*max(facing,0.);
   vec3 absorption=exp(-vec3(.035,.012,.008)*min(dist,7.));
   return (base*diffuse+vec3(specular)*(neon?.24:leafHit?.012:soilHit?.006:stoneHit?.045:.04))*absorption;
  }
  // Original ray-box termination, with the open aquarium looking onto the timber slab.
  vec2 bounds=intersectCube(origin,ray,vec3(-3.,0.,-1.5),vec3(3.,3.1,1.5));
  float t=(-.19-origin.y)/ray.y;if(t>0.){vec3 p=origin+t*ray;if(abs(p.x)<4.5&&abs(p.z)<2.9)return texture2D(wood,vec2(p.x/9.+.5,p.z/5.8+.5)).rgb*.65;}
  float strip=pow(max(dot(ray,normalize(vec3(-.4,1.,.2))),0.),180.);
  return vec3(strip*.9);
 }

 float waterHeight(vec2 p){return waterY+texture2D(heightfield,vec2(p.x/6.+.5,.5-p.y/3.)).r;}
 // Split at a water interface without calling the scene tracer here.
 // Keeping one call site for BVH traversal prevents driver-side shader expansion.
 void splitWaterRay(vec3 origin,vec3 ray,out vec3 o0,out vec3 d0,out vec3 o1,out vec3 d1,out float weight,out bool waterTIR){
  o0=origin;d0=ray;o1=origin;d1=ray;weight=0.;waterTIR=false;
  if(abs(ray.y)<.0001)return;
  float t=(waterY-origin.y)/ray.y;
  if(t<=.002)return;
  for(int i=0;i<4;i++){vec3 q=origin+ray*t;t=(waterHeight(q.xz)-origin.y)/ray.y;}
  vec3 q=origin+ray*t;
  if(t<=.002||abs(q.x)>2.97||abs(q.z)>1.47)return;
  uvec4 face=uvec4(0);vec3 fn=vec3(0.),bary=vec3(0.);float side=1.,distance=1.e20;
  bool occupied=bvhIntersectFirstHit(bvh,origin,ray,face,fn,bary,side,distance);
  if(occupied&&distance<t)return;
  float dx=.094,dz=.047;
  vec3 n=normalize(vec3((waterHeight(q.xz-vec2(dx,0.))-waterHeight(q.xz+vec2(dx,0.)))/(2.*dx),1.,(waterHeight(q.xz-vec2(0.,dz))-waterHeight(q.xz+vec2(0.,dz)))/(2.*dz)));
  bool above=ray.y<0.;if(!above)n=-n;
  o1=q+n*.004;d1=reflect(ray,n);o0=q-n*.004;d0=refract(ray,n,above?1./1.333:1.333);
  weight=mix(.0204,1.,pow(1.-max(0.,dot(n,-ray)),3.));
  if(length(d0)<.01){o0=o1;d0=d1;weight=0.;waterTIR=true;}
 }
 void main(){
  vec3 normal=normalize(worldNormal),incomingRay=normalize(worldPosition-cameraPosition);
  bool entering=dot(incomingRay,normal)<0.;if(!entering)normal=-normal;
  float ior=isGlass>.5?1.52:1.333;
  float eta=entering?1./ior:ior;
  if(isGlass>.5){eta=worldPosition.y<waterY?1./1.333:1.;}
  vec3 reflectedRay=reflect(incomingRay,normal);
  vec3 refractedRay=refract(incomingRay,normal,eta);
  float f0=pow((1.-ior)/(1.+ior),2.);
  float fresnel=mix(f0,1.,pow(1.-dot(normal,-incomingRay),3.));
  vec3 result=vec3(0.);
  bool tir=length(refractedRay)<.01;if(tir)fresnel=1.;
  for(int branch=0;branch<2;branch++){
   float primaryWeight=branch==0?fresnel:1.-fresnel;
   if(primaryWeight<.0001)continue;
   vec3 origin=branch==0?worldPosition+normal*.003:worldPosition-normal*.004;
   vec3 direction=branch==0?reflectedRay:refractedRay;
   vec3 o0=origin,d0=direction,o1=origin,d1=direction;float secondaryWeight=0.;bool waterTIR=false;
   if(isGlass>.5)splitWaterRay(origin,direction,o0,d0,o1,d1,secondaryWeight,waterTIR);
   for(int secondary=0;secondary<2;secondary++){
    float weight=primaryWeight*(secondary==0?1.-secondaryWeight:secondaryWeight);
    if(weight<.0001)continue;
    result+=sceneRay(secondary==0?o0:o1,secondary==0?d0:d1,branch==0||secondary==1||waterTIR)*weight;
   }
  }
  gl_FragColor=vec4(result,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;function C(e){return new Y({uniforms:{...Q,isGlass:{value:e}},vertexShader:"varying vec3 worldPosition,worldNormal;void main(){worldPosition=(modelMatrix*vec4(position,1.)).xyz;worldNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(worldPosition,1.);}",fragmentShader:ee,side:ue})}const te=x.material,q=C(0);q.side=de;const ie=C(1),N=[{mesh:x,base:te,ray:q,order:x.renderOrder}];h.traverse(e=>{e.isMesh&&e.material===z&&N.push({mesh:e,base:z,ray:ie,order:e.renderOrder})});const W=[];for(const{mesh:e,ray:t}of N){const a=new Y({vertexShader:t.vertexShader,fragmentShader:"void main(){gl_FragColor=vec4(0.);}",colorWrite:!1,depthWrite:!0,side:t.side}),r=new fe(e.geometry,a);r.position.copy(e.position),r.quaternion.copy(e.quaternion),r.scale.copy(e.scale),r.renderOrder=2,r.userData.rayIgnore=!0,r.visible=!1,h.add(r),W.push(r)}return{setEnabled(e){for(const{mesh:t,base:a,ray:r,order:i}of N)t.material=e?r:a,t.renderOrder=e&&t!==x?4:i;for(const t of W)t.visible=e},update(e=!1){if(y.needsUpdate=!0,H.forEach((t,a)=>{t.group.updateMatrixWorld(!0),O[a].copy(t.group.matrixWorld).invert(),V[a]=t.poseIndex||0}),e){const t=s.attributes.position;for(const a of R){const r=a.object,i=r.geometry.attributes.position,n=r.geometry.index;if(a.version!==i.version){a.version=i.version,d.copy(r.matrixWorld),r.isInstancedMesh&&(r.getMatrixAt(a.instance,g),d.multiply(g)),b.getNormalMatrix(d);for(let o=0;o<a.count;o++){const v=n?n.getX(o):o;l.fromBufferAttribute(i,v).applyMatrix4(d),t.setXYZ(a.start+o,l.x,l.y,l.z),c.fromBufferAttribute(r.geometry.attributes.normal,v).applyNormalMatrix(b),s.attributes.leafNormal.setXYZW(a.start+o,c.x,c.y,c.z,1)}}}t.needsUpdate=!0,F.refit(),J(),w.image.data.set(s.attributes.leafNormal.array),w.needsUpdate=!0}},triangles:s.attributes.position.count/3}}export{ge as installRayWater};
