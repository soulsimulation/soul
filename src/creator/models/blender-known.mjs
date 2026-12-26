// What a Blender file may hold to be read here: only what belongs to the model itself is taken from it. Kinds of node, modifier
// and data that are not named here are refused, also those that a later Blender adds. From Blender 5.1.1's own lists.

/** Kinds of node in geometry nodes, by the start of their name. */
export const NODES = {
  FunctionNode: `
    AlignEulerToVector AlignRotationToVector AxesToRotation AxisAngleToRotation BitMath BooleanMath CombineColor CombineMatrix CombineTransform
    Compare EulerToRotation FindInString FloatToInt FormatString HashValue InputBool InputColor InputInt InputRotation InputSpecialCharacters
    InputString InputVector IntegerMath InvertMatrix InvertRotation MatchString MatrixDeterminant MatrixMultiply MatrixSVD ProjectPoint
    QuaternionToRotation RandomValue ReplaceString RotateEuler RotateRotation RotateVector RotationToAxisAngle RotationToEuler RotationToQuaternion
    SeparateColor SeparateMatrix SeparateTransform SliceString StringLength StringToValue TransformDirection TransformPoint TransposeMatrix
    ValueToString`,
  GeometryNode: `
    AccumulateField AttributeDomainSize AttributeStatistic BlurAttribute BoneInfo BoundBox CameraInfo CaptureAttribute CollectionInfo ConvexHull
    CornersOfEdge CornersOfFace CornersOfVertex CubeGridTopology CurveArc CurveEndpointSelection CurveHandleTypeSelection CurveLength CurveOfPoint
    CurvePrimitiveBezierSegment CurvePrimitiveCircle CurvePrimitiveLine CurvePrimitiveQuadrilateral CurveQuadraticBezier CurveSetHandles CurveSpiral
    CurveSplineType CurveStar CurveToMesh CurveToPoints CurvesToGreasePencil DeformCurvesOnSurface DeleteGeometry DistributePointsInGrid
    DistributePointsInVolume DistributePointsOnFaces DualMesh DuplicateElements EdgePathsToCurves EdgePathsToSelection EdgesOfCorner EdgesOfVertex
    EdgesToFaceGroups ExtrudeMesh FaceOfCorner FieldAtIndex FieldAverage FieldMinAndMax FieldOnDomain FieldToGrid FieldToList FieldVariance FillCurve
    FilletCurve FlipFaces ForeachGeometryElementInput ForeachGeometryElementOutput GeometryToInstance GetGeometryBundle GizmoDial GizmoLinear
    GizmoTransform GreasePencilToCurves GridAdvect GridClip GridCurl GridDilateAndErode GridDivergence GridGradient GridInfo GridLaplacian GridMean
    GridMedian GridPrune GridToMesh GridToPoints GridVoxelize Group ImageInfo ImageTexture IndexOfNearest IndexSwitch InputActiveCamera
    InputCollection InputCurveHandlePositions InputCurveTilt InputEdgeSmooth InputID InputImage InputIndex InputInstanceBounds InputInstanceRotation
    InputInstanceScale InputMaterial InputMaterialIndex InputMeshEdgeAngle InputMeshEdgeNeighbors InputMeshEdgeVertices InputMeshFaceArea
    InputMeshFaceIsPlanar InputMeshFaceNeighbors InputMeshIsland InputMeshVertexNeighbors InputNamedAttribute InputNamedLayerSelection InputNormal
    InputObject InputPosition InputRadius InputSceneTime InputShadeSmooth InputShortestEdgePaths InputSplineCyclic InputSplineResolution InputTangent
    InputVoxelIndex InstanceOnPoints InstanceTransform InstancesToPoints InterpolateCurves IsViewport JoinGeometry ListGetItem ListLength
    MaterialSelection MenuSwitch MergeByDistance MergeLayers MeshBoolean MeshCircle MeshCone MeshCube MeshCylinder MeshFaceSetBoundaries MeshGrid
    MeshIcoSphere MeshLine MeshToCurve MeshToDensityGrid MeshToPoints MeshToSDFGrid MeshToVolume MeshUVSphere ObjectInfo OffsetCornerInFace
    OffsetPointInCurve Points PointsOfCurve PointsToCurves PointsToSDFGrid PointsToVertices PointsToVolume Proximity Raycast RealizeInstances
    RemoveAttribute RepeatInput RepeatOutput ReplaceMaterial ResampleCurve ReverseCurve RotateInstances SDFGridBoolean SDFGridFillet SDFGridLaplacian
    SDFGridMean SDFGridMeanCurvature SDFGridMedian SDFGridOffset SampleCurve SampleGrid SampleGridIndex SampleIndex SampleNearest SampleNearestSurface
    SampleUVSurface ScaleElements ScaleInstances SelfObject SeparateComponents SeparateGeometry SetCurveHandlePositions SetCurveNormal SetCurveRadius
    SetCurveTilt SetGeometryBundle SetGeometryName SetGreasePencilColor SetGreasePencilDepth SetGreasePencilSoftness SetGridBackground
    SetGridTransform SetID SetInstanceTransform SetMaterial SetMaterialIndex SetMeshNormal SetPointRadius SetPosition SetShadeSmooth SetSplineCyclic
    SetSplineResolution SortElements SplineLength SplineParameter SplitEdges SplitToInstances StoreNamedAttribute StoreNamedGrid StringJoin
    StringToCurves SubdivideCurve SubdivideMesh SubdivisionSurface Switch Transform TranslateInstances Triangulate TrimCurve UVPackIslands UVTangent
    UVUnwrap VertexOfCorner Viewer ViewportTransform VolumeCube VolumeToMesh Warning`,
  Node: `
    ClosureInput ClosureOutput CombineBundle EnableOutput EvaluateClosure Frame GetBundleItem GroupInput GroupOutput JoinBundle Reroute SeparateBundle
    StoreBundleItem`,
  ShaderNode: `
    Blackbody Clamp CombineXYZ FloatCurve Gamma MapRange Math Mix MixRGB RGBCurve RadialTiling SeparateXYZ TexBrick TexChecker TexGabor TexGradient
    TexMagic TexNoise TexVoronoi TexWave TexWhiteNoise ValToRGB Value VectorCurve VectorMath VectorRotate`,
};
/** Kinds of modifier. */
export const MODIFIERS = `
    GREASE_PENCIL_VERTEX_WEIGHT_PROXIMITY DATA_TRANSFER NORMAL_EDIT WEIGHTED_NORMAL UV_PROJECT UV_WARP VERTEX_WEIGHT_EDIT VERTEX_WEIGHT_MIX
    VERTEX_WEIGHT_PROXIMITY GREASE_PENCIL_COLOR GREASE_PENCIL_TINT GREASE_PENCIL_OPACITY GREASE_PENCIL_VERTEX_WEIGHT_ANGLE GREASE_PENCIL_TIME
    GREASE_PENCIL_TEXTURE ARRAY BEVEL BOOLEAN BUILD DECIMATE EDGE_SPLIT NODES MASK MIRROR MESH_TO_VOLUME MULTIRES REMESH SCREW SKIN SOLIDIFY SUBSURF
    TRIANGULATE VOLUME_TO_MESH WELD WIREFRAME GREASE_PENCIL_ARRAY GREASE_PENCIL_BUILD GREASE_PENCIL_LENGTH LINEART GREASE_PENCIL_MIRROR
    GREASE_PENCIL_MULTIPLY GREASE_PENCIL_SIMPLIFY GREASE_PENCIL_SUBDIV GREASE_PENCIL_ENVELOPE GREASE_PENCIL_OUTLINE ARMATURE CAST CURVE DISPLACE HOOK
    LAPLACIANDEFORM LATTICE MESH_DEFORM SHRINKWRAP SIMPLE_DEFORM SMOOTH CORRECTIVE_SMOOTH LAPLACIANSMOOTH SURFACE_DEFORM WARP WAVE VOLUME_DISPLACE
    GREASE_PENCIL_HOOK GREASE_PENCIL_NOISE GREASE_PENCIL_OFFSET GREASE_PENCIL_SMOOTH GREASE_PENCIL_THICKNESS GREASE_PENCIL_LATTICE GREASE_PENCIL_DASH
    GREASE_PENCIL_ARMATURE GREASE_PENCIL_SHRINKWRAP CLOTH COLLISION EXPLODE PARTICLE_INSTANCE PARTICLE_SYSTEM SOFT_BODY SURFACE`;
/** Kinds of data: what the file's lists are called. */
export const DATA_KINDS = `
    cameras scenes objects materials node_groups meshes lights libraries screens window_managers images lattices curves metaballs fonts textures
    brushes worlds collections shape_keys texts speakers sounds armatures actions particles palettes annotations grease_pencils grease_pencils_v3 movieclips masks
    linestyles paint_curves workspaces lightprobes hair_curves pointclouds`;
