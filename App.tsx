import React, { useState, useCallback } from 'react';
import { Upload, X, Loader, Sparkles } from 'lucide-react';

// --- API Configuration ---
// NOTE: The API key is left empty; the environment automatically provides it.
const apiKey = ""; 
const API_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent";

/**
 * Utility function to convert a File object to a Base64 string for API transmission.
 * @param {File} file The image file to convert.
 * @returns {Promise<string>} The base64 encoded string of the image data.
 */
const fileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result.split(',')[1]); // Only the Base64 part
        reader.onerror = (error) => reject(error);
    });
};

/**
 * Implements exponential backoff retry logic for the API call.
 * @param {Function} fn The function (API call) to execute.
 * @param {number} retries The number of retries remaining.
 * @returns The result of the successful API call.
 */
const withRetry = async (fn, retries = 3) => {
    for (let i = 0; i < retries; i++) {
        try {
            return await fn();
        } catch (error) {
            if (i === retries - 1) throw error;
            const delay = Math.pow(2, i) * 1000 + Math.random() * 1000;
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
};

/**
 * Main application component for the AI Image Enhancer.
 */
const App = () => {
    const [originalImage, setOriginalImage] = useState(null); // Base64 image for display
    const [originalMimeType, setOriginalMimeType] = useState(null); // Mime type of original image
    const [enhancedImage, setEnhancedImage] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [statusMessage, setStatusMessage] = useState("Upload a photo to begin enhancement.");

    /**
     * Handles the file selection event, converts the file to Base64, and updates state.
     */
    const handleImageUpload = useCallback(async (event) => {
        const file = event.target.files[0];
        if (!file || !file.type.startsWith('image/')) {
            setStatusMessage("Please upload a valid image file (PNG or JPEG).");
            return;
        }

        try {
            const base64Data = await fileToBase64(file);
            const dataUrl = `data:${file.type};base64,${base64Data}`;
            setOriginalImage(dataUrl);
            setOriginalMimeType(file.type);
            setEnhancedImage(null);
            setStatusMessage("Image ready. Click 'Enhance' to proceed.");
        } catch (error) {
            console.error("Error reading file:", error);
            setStatusMessage("Failed to read image file.");
        }
    }, []);

    /**
     * Resets the application state to its initial blank state.
     */
    const resetApp = () => {
        setOriginalImage(null);
        setOriginalMimeType(null);
        setEnhancedImage(null);
        setIsLoading(false);
        setStatusMessage("Upload a photo to begin enhancement.");
        // Clear file input manually
        document.getElementById('file-upload-input').value = '';
    };

    /**
     * Calls the Gemini API to enhance the image using a specific prompt.
     */
    const enhanceImage = useCallback(async () => {
        if (!originalImage || !originalMimeType) {
            setStatusMessage("Please upload an image first.");
            return;
        }

        setIsLoading(true);
        setEnhancedImage(null);
        setStatusMessage("Enhancing image... This may take up to 30 seconds.");

        // Extract the raw Base64 data from the data URL
        const base64Image = originalImage.split(',')[1];
        
        const systemPrompt = "You are an expert image processor. Your task is to accept a low-quality or blurry image and transform it into a high-definition, professionally captured photograph. Do not generate text, only the enhanced image.";
        
        // FIX: Replaced '8K resolution' with a focus on 'maximum possible resolution and pixel density' 
        // to maximize the output quality and detail retention when zoomed.
        const userPrompt = "Take this input image and apply professional-grade image enhancement techniques. Perform extreme super-resolution upscaling to generate the **maximum possible resolution and pixel density**, far surpassing the input image. Reduce all noise, critically sharpen fine details, and optimize contrast and lighting for photorealistic clarity. The final output must achieve ultimate high-fidelity, equivalent to a native 8K camera capture, maintaining absolute sharpness and detail when zoomed. Return only the enhanced image.";

        const payload = {
            contents: [{
                parts: [
                    { text: userPrompt },
                    {
                        inlineData: {
                            mimeType: originalMimeType,
                            data: base64Image,
                        },
                    },
                ],
            }],
            systemInstruction: {
                parts: [{ text: systemPrompt }]
            },
            generationConfig: {
                responseModalities: ['TEXT', 'IMAGE']
            },
        };

        try {
            const response = await withRetry(async () => {
                const res = await fetch(API_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                if (!res.ok) {
                    throw new Error(`API call failed with status: ${res.status}`);
                }
                return res.json();
            });

            const base64Data = response?.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData?.data;

            if (base64Data) {
                const dataUrl = `data:image/png;base64,${base64Data}`;
                setEnhancedImage(dataUrl);
                setStatusMessage("Image enhancement complete! The result is below.");
            } else {
                console.error("API response missing image data:", response);
                setStatusMessage("Enhancement failed. Could not retrieve the processed image data.");
            }

        } catch (error) {
            console.error("Error enhancing image:", error);
            setStatusMessage(`Enhancement failed due to an API error. Please try again.`);
        } finally {
            setIsLoading(false);
        }
    }, [originalImage, originalMimeType]);

    // UI for the upload area
    const UploadArea = () => (
        <div 
            className="flex flex-col items-center justify-center p-6 bg-white border-2 border-dashed border-indigo-300 rounded-xl cursor-pointer hover:border-indigo-500 transition duration-300 shadow-inner"
            onClick={() => document.getElementById('file-upload-input').click()}
        >
            <Upload className="w-10 h-10 text-indigo-500 mb-3" />
            <p className="text-sm font-semibold text-gray-700">Click to upload your image</p>
            <p className="text-xs text-gray-500">PNG, JPG/JPEG (max 4MB)</p>
            <input 
                id="file-upload-input" 
                type="file" 
                accept="image/png, image/jpeg" 
                onChange={handleImageUpload} 
                className="hidden" 
            />
        </div>
    );

    // UI for image display
    const ImageDisplay = ({ title, imageSrc, isEnhanced }) => (
        <div className="flex flex-col items-center p-4 bg-white rounded-xl shadow-lg h-full">
            <h3 className={`text-lg font-bold mb-3 ${isEnhanced ? 'text-indigo-600' : 'text-gray-700'} flex items-center`}>
                {isEnhanced && <Sparkles className="w-5 h-5 mr-1 text-yellow-500" />}
                {title}
            </h3>
            <div className="w-full h-auto max-h-[70vh] border border-gray-200 rounded-lg overflow-hidden flex justify-center items-center bg-gray-50">
                {imageSrc ? (
                    <img 
                        src={imageSrc} 
                        alt={title} 
                        className="max-w-full max-h-full object-contain transition duration-500 hover:scale-[1.05] cursor-zoom-in"
                    />
                ) : (
                    <div className="text-center p-10 text-gray-400">
                        {isLoading ? 'Processing...' : 'No image loaded.'}
                    </div>
                )}
            </div>
            {isEnhanced && imageSrc && (
                <a 
                    href={imageSrc} 
                    download="enhanced_image.png"
                    className="mt-4 w-full text-center py-2 bg-indigo-600 text-white font-semibold rounded-lg hover:bg-indigo-700 transition duration-300"
                >
                    Download Enhanced Image
                </a>
            )}
        </div>
    );


    return (
        <div className="min-h-screen bg-gray-50 p-4 sm:p-8 font-sans">
            <div className="max-w-7xl mx-auto">
                <header className="text-center mb-10">
                    <h1 className="text-4xl sm:text-5xl font-extrabold text-gray-900 mb-2 tracking-tight">
                        AI Premium Photo Enhancer
                    </h1>
                    <p className="text-xl text-indigo-600 font-medium">
                        Transform blurry photos into HD, professional-grade captures.
                    </p>
                </header>

                <main>
                    {/* Control Panel */}
                    <div className="bg-white p-6 rounded-2xl shadow-xl mb-8 border border-gray-100">
                        <h2 className="text-2xl font-bold text-gray-800 mb-4">Step 1: Upload & Enhance</h2>
                        
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                            {/* 1. Upload/Original Image Preview */}
                            <div className="col-span-1">
                                {originalImage ? (
                                    <div className="relative p-2 border border-gray-200 rounded-xl bg-gray-50">
                                        <img src={originalImage} alt="Original Preview" className="w-full h-auto object-contain rounded-lg max-h-48" />
                                        <button 
                                            onClick={resetApp}
                                            className="absolute top-0 right-0 m-1 p-1 bg-red-500 text-white rounded-full shadow-md hover:bg-red-600 transition"
                                            aria-label="Remove image"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                ) : (
                                    <UploadArea />
                                )}
                            </div>

                            {/* 2. Action Button & Status */}
                            <div className="col-span-1 flex flex-col items-center space-y-4">
                                <button
                                    onClick={enhanceImage}
                                    disabled={isLoading || !originalImage}
                                    className={`w-full max-w-xs py-3 px-6 rounded-full font-bold text-lg transition duration-300 shadow-lg 
                                        ${originalImage && !isLoading 
                                            ? 'bg-indigo-600 text-white hover:bg-indigo-700 hover:shadow-xl'
                                            : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                        }`}
                                >
                                    {isLoading ? (
                                        <div className="flex items-center justify-center">
                                            <Loader className="w-5 h-5 mr-3 animate-spin" />
                                            Processing...
                                        </div>
                                    ) : (
                                        <span className="flex items-center justify-center">
                                            <Sparkles className="w-5 h-5 mr-2" />
                                            Enhance Photo
                                        </span>
                                    )}
                                </button>
                                <p className={`text-sm font-medium ${isLoading ? 'text-indigo-600 animate-pulse' : 'text-gray-500'}`}>
                                    {statusMessage}
                                </p>
                            </div>
                            
                            {/* 3. Enhanced Image Preview Placeholder */}
                            <div className="col-span-1 p-2 bg-gray-100 rounded-xl text-center text-sm text-gray-500 h-full flex items-center justify-center">
                                {enhancedImage ? (
                                    <img src={enhancedImage} alt="Enhanced Result" className="w-full h-auto object-contain rounded-lg max-h-48" />
                                ) : (
                                    <p className="p-4">Enhanced image preview will appear here.</p>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Result Comparison Area (Step 2) */}
                    <div className="bg-white p-6 rounded-2xl shadow-xl border border-gray-100">
                        <h2 className="text-2xl font-bold text-gray-800 mb-6">Step 2: Compare Results</h2>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                            <ImageDisplay 
                                title="Original Image" 
                                imageSrc={originalImage} 
                                isEnhanced={false} 
                            />
                            <ImageDisplay 
                                title="Enhanced HD Result" 
                                imageSrc={enhancedImage} 
                                isEnhanced={true} 
                            />
                        </div>
                    </div>

                    {/* Footer / Info */}
                    <div className="mt-10 pt-6 border-t border-gray-200 text-center text-sm text-gray-500">
                        <p>Powered by the Gemini Image Generation API for high-fidelity image transformation.</p>
                    </div>
                </main>
            </div>
        </div>
    );
};

export default App;
