import { useState, useContext, useEffect, useRef } from "react";
import api from "../utils/api";
import userContext from "../context";

const CATEGORIES = [
    { value: "food", label: "Food" },
    { value: "beverages", label: "Beverages" },
    { value: "dairy", label: "Dairy" },
    { value: "snacks", label: "Snacks" },
    { value: "household", label: "Household" },
    { value: "personal care", label: "Personal Care" },
    { value: "other", label: "Other" },
];

const Billing = () => {
    const { userid, token, handleLogout } = useContext(userContext);
    const cartStorageKey = userid ? `billing_cart_${userid}` : null;
    const customerStorageKey = userid ? `billing_customer_${userid}` : null;

    const [products, setProducts] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [selectedcustomer, setSelectedCustomer] = useState(() => {
        if (!customerStorageKey) return "none";
        return localStorage.getItem(customerStorageKey) || "none";
    });
    const [searchQuery, setSearchQuery] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [cart, setCart] = useState(() => {
        if (!cartStorageKey) return [];
        try {
            const saved = localStorage.getItem(cartStorageKey);
            const parsed = saved ? JSON.parse(saved) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    });
    const [total, setTotal] = useState(() => {
        if (!cartStorageKey) return 0;
        try {
            const saved = localStorage.getItem(cartStorageKey);
            const parsed = saved ? JSON.parse(saved) : [];
            if (!Array.isArray(parsed)) return 0;
            return parsed.reduce(
                (sum, item) => sum + Number(item.productprice) * Number(item.count),
                0
            );
        } catch {
            return 0;
        }
    });
    const [billno, setBillno] = useState(0);
    const [recording, setRecording] = useState(false);
    const [voiceLoading, setVoiceLoading] = useState(false);
    const [voiceStatus, setVoiceStatus] = useState('');
    const [unmatchedPhrases, setUnmatchedPhrases] = useState([]);
    const [teachTargets, setTeachTargets] = useState({});
    const [voiceTranscripts, setVoiceTranscripts] = useState([]);
    const mediaRecorderRef = useRef(null);
    const audioChunksRef = useRef([]);
    const mediaStreamRef = useRef(null);
    const audioCtxRef = useRef(null);
    const silenceTimerRef = useRef(null);

    const getallproducts = async () => {
        if (!userid || !token) return;
        try {
            const response = await api.get(`/getallproducts/${userid}`, {
                headers: { authorization: `Bearer ${token}` },
            });
            setProducts(response.data);
        } catch (err) {
            if (err.response?.status === 401) handleLogout(true);
            console.error(err);
        }
    };
    const getallcustomers = async () => {
        if (!userid || !token) return;
        try {
            const response = await api.get(`/getallcustomers/${userid}`, {
                headers: { authorization: `Bearer ${token}` },
            });
            setCustomers(response.data);
            console.log(customers);
        } catch (err) {
            if (err.response?.status === 401) handleLogout(true);
            console.error(err);
        }
    }
    const addtocart = (item) => {
        const existing = cart.find((product) => product.productid === item.productid);
        if (existing) {
            if (existing.count >= item.quantity) {
                alert("out of stock");
                return;
            }
            setCart(cart.map((product) => {
                if (product.productid === item.productid) {
                    return { productid: product.productid, count: product.count + 1, productname: product.productname, productprice: product.productprice }
                }
                return { productid: product.productid, count: product.count, productname: product.productname, productprice: product.productprice }
            }))
        } else {
            if (item.quantity <= 0) {
                alert("out of stock");
                return;
            }
            setCart([...cart, { productid: item.productid, count: 1, productname: item.productname, productprice: item.price }]);
        }
        setTotal(total + item.price);
        console.log(cart);
        console.log(total);
    };
    const removefromcart = (productid) => {
        const item = cart.find((product) => product.productid === productid);
        if (!item) return;
        setCart(cart.filter((product) => product.productid !== productid));
        setTotal(total - item.productprice * item.count);
    };
    const submitBill = async (billCart, billTotal, customerId, transcriptsToLearn = [], isAutoVoice = false) => {
        try {
            if (billCart.length === 0) {
                alert("Cart is empty");
                return false;
            }
            await api.post(`/generatebill/${userid}`, { cart: billCart, total: billTotal, customerid: customerId }, {
                headers: { authorization: `Bearer ${token}` },
            });

            if (transcriptsToLearn.length === 1 && billCart.length === 1) {
                api.post(
                    '/genie/voice-learn',
                    { mappings: [{ phrase: transcriptsToLearn[0], productid: billCart[0].productid }] },
                    { headers: { authorization: `Bearer ${token}` } }
                ).catch((learnErr) => console.error('Voice auto-learn skipped:', learnErr));
            }

            alert(isAutoVoice ? "Bill completed automatically via voice!" : "bill generated successfully");
            setCart([]);
            setTotal(0);
            setSelectedCustomer("none");
            setVoiceStatus('');
            setUnmatchedPhrases([]);
            setTeachTargets({});
            setVoiceTranscripts([]);
            getbillno();
            getallproducts();
            return true;
        } catch (err) {
            if (err.response?.status === 401) handleLogout(true);
            console.error(err);
            return false;
        }
    };

    const generatebill = async () => {
        await submitBill(cart, total, selectedcustomer, voiceTranscripts, false);
    };
    const getbillno = async () => {
        if (!userid || !token) return;
        try {
            const response = await api.get(`/getbillno/${userid}`, {
                headers: { authorization: `Bearer ${token}` },
            });
            setBillno(response.data.billno);
        } catch (err) {
            if (err.response?.status === 401) handleLogout(true);
            console.error(err);
        }
    }


    useEffect(() => {
        getallproducts();
        getallcustomers();
        getbillno();
    }, [userid, token]);

    useEffect(() => {
        if (cartStorageKey) {
            localStorage.setItem(cartStorageKey, JSON.stringify(cart));
        }
    }, [cart, cartStorageKey]);

    useEffect(() => {
        if (customerStorageKey) {
            localStorage.setItem(customerStorageKey, selectedcustomer);
        }
    }, [selectedcustomer, customerStorageKey]);

    useEffect(() => {
        return () => {
            if (silenceTimerRef.current) {
                clearInterval(silenceTimerRef.current);
            }
            if (audioCtxRef.current) {
                audioCtxRef.current.close().catch(() => {});
            }
            if (mediaStreamRef.current) {
                mediaStreamRef.current.getTracks().forEach((track) => track.stop());
            }
        };
    }, []);

    const applyVoiceBillResult = async (data) => {
        const effectiveCustomer =
            selectedcustomer && selectedcustomer !== 'none'
                ? selectedcustomer
                : data.customer_id || 'none';

        if (effectiveCustomer !== selectedcustomer) {
            setSelectedCustomer(effectiveCustomer);
        }

        const nextCart = cart.map((item) => ({ ...item }));
        const warnings = [];
        let addedCount = 0;

        for (const spokenItem of data.items || []) {
            const product = products.find((p) => p.productid === spokenItem.productid);
            if (!product || product.quantity <= 0) {
                warnings.push(`${spokenItem.productname} (out of stock)`);
                continue;
            }

            const existing = nextCart.find((c) => c.productid === product.productid);
            const currentCount = existing ? existing.count : 0;
            const availableToAdd = product.quantity - currentCount;

            if (availableToAdd <= 0) {
                warnings.push(`${product.productname} (max stock reached)`);
                continue;
            }

            const addQty = Math.min(Number(spokenItem.quantity) || 1, availableToAdd);
            if (addQty < (Number(spokenItem.quantity) || 1)) {
                warnings.push(`${product.productname} capped at ${availableToAdd} left`);
            }

            if (existing) {
                existing.count += addQty;
            } else {
                nextCart.push({
                    productid: product.productid,
                    count: addQty,
                    productname: product.productname,
                    productprice: product.price,
                });
            }
            addedCount += addQty;
        }

        const nextTotal = nextCart.reduce(
            (sum, item) => sum + Number(item.productprice) * Number(item.count),
            0
        );
        setCart(nextCart);
        setTotal(nextTotal);

        const unmatched = data.unmatched || [];
        setUnmatchedPhrases(unmatched);
        if (unmatched.length > 0) {
            warnings.push(`Not found: ${unmatched.join(', ')}`);
        }
        const nextTranscripts = data.transcript
            ? [...voiceTranscripts, data.transcript]
            : voiceTranscripts;
        if (data.transcript) {
            setVoiceTranscripts(nextTranscripts);
        }

        const heardText = data.transcript ? `Heard: "${data.transcript}". ` : '';
        const summaryText = `Added ${addedCount} item(s) to bill.`;
        const warningText = warnings.length > 0 ? ` (${warnings.join('; ')})` : '';

        const shouldFinalize = Boolean(data.should_finalize);
        if (shouldFinalize && nextCart.length > 0 && unmatched.length === 0) {
            setVoiceStatus(`${heardText}${summaryText} Completing bill...`);
            await submitBill(nextCart, nextTotal, effectiveCustomer, nextTranscripts, true);
            return;
        }

        setVoiceStatus(`${heardText}${summaryText}${warningText}`);
    };

    const handleTeachPhrase = async (phrase) => {
        const targetProductId = teachTargets[phrase];
        if (!targetProductId) return;
        const product = products.find((p) => p.productid === targetProductId);
        if (!product) return;

        try {
            await api.post(
                '/genie/voice-learn',
                { mappings: [{ phrase, productid: product.productid }] },
                { headers: { authorization: `Bearer ${token}` } }
            );
            addtocart(product);
            setUnmatchedPhrases((prev) => prev.filter((item) => item !== phrase));
            setVoiceStatus(`Learned "${phrase}" → "${product.productname}" for your shop and added 1 unit to bill.`);
        } catch (err) {
            if (err.response?.status === 401) {
                handleLogout(true);
                return;
            }
            console.error(err);
            alert(err.response?.data?.message || 'Failed to save learned phrase');
        }
    };

    const sendVoiceAudio = async (audioBlob) => {
        setVoiceLoading(true);
        setVoiceStatus('Understanding your voice order...');
        try {
            const base64Audio = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => {
                    const result = String(reader.result || '');
                    const commaIdx = result.indexOf(',');
                    resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
                };
                reader.onerror = () => reject(new Error('Failed to read audio'));
                reader.readAsDataURL(audioBlob);
            });

            const response = await api.post(
                '/genie/voice-bill',
                {
                    audio_base64: base64Audio,
                    mime_type: audioBlob.type || 'audio/webm',
                },
                { headers: { authorization: `Bearer ${token}` } }
            );
            console.log('Voice bill response:', response.data);
            await applyVoiceBillResult(response.data);
        } catch (err) {
            if (err.response?.status === 401) {
                handleLogout(true);
                return;
            }
            console.error(err);
            setVoiceStatus(err.response?.data?.message || 'Could not process voice order.');
        } finally {
            setVoiceLoading(false);
        }
    };

    const stopSilenceWatcher = () => {
        if (silenceTimerRef.current) {
            clearInterval(silenceTimerRef.current);
            silenceTimerRef.current = null;
        }
        if (audioCtxRef.current) {
            audioCtxRef.current.close().catch(() => {});
            audioCtxRef.current = null;
        }
    };

    const startSilenceWatcher = (stream, recorder) => {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        try {
            const audioCtx = new AudioCtx();
            audioCtxRef.current = audioCtx;
            if (audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }

            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 1024;
            source.connect(analyser);

            const dataArray = new Uint8Array(analyser.fftSize);
            let hasSpoken = false;
            let noiseFloor = null;
            let peakRms = 0;
            let lastSoundAt = Date.now();
            const startedAt = Date.now();

            silenceTimerRef.current = setInterval(() => {
                if (recorder.state !== 'recording') {
                    stopSilenceWatcher();
                    return;
                }
                analyser.getByteTimeDomainData(dataArray);
                let sumSq = 0;
                for (let i = 0; i < dataArray.length; i++) {
                    const v = (dataArray[i] - 128) / 128;
                    sumSq += v * v;
                }
                const rms = Math.sqrt(sumSq / dataArray.length);
                const now = Date.now();

                // Calibrate room noise floor during the first 400ms
                if (now - startedAt < 400) {
                    noiseFloor = noiseFloor === null ? rms : Math.min(noiseFloor, rms) * 0.7 + rms * 0.3;
                    return;
                }

                const baseNoise = Math.max(noiseFloor ?? 0.01, 0.008);
                const speechStartThreshold = Math.max(baseNoise * 2.0, 0.02);

                if (!hasSpoken) {
                    if (rms > speechStartThreshold) {
                        hasSpoken = true;
                        peakRms = rms;
                        lastSoundAt = now;
                    } else {
                        noiseFloor = baseNoise * 0.9 + rms * 0.1;
                        if (now - startedAt >= 10000) {
                            stopSilenceWatcher();
                            setRecording(false);
                            recorder.stop();
                        }
                    }
                    return;
                }

                if (rms > peakRms) {
                    peakRms = rms;
                }
                const activeSpeechThreshold = Math.max(
                    baseNoise * 1.6,
                    baseNoise + (peakRms - baseNoise) * 0.25
                );

                if (rms > activeSpeechThreshold) {
                    lastSoundAt = now;
                } else if (now - lastSoundAt >= 1400) {
                    console.log('Auto-stopped after pause', { baseNoise, peakRms, rms });
                    stopSilenceWatcher();
                    setRecording(false);
                    recorder.stop();
                }
            }, 120);
        } catch {
            // Fallback: user can still click Stop manually
        }
    };

    const handleVoiceBillClick = async () => {
        if (voiceLoading) return;

        if (recording) {
            stopSilenceWatcher();
            mediaRecorderRef.current?.stop();
            setRecording(false);
            return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert('Voice recording is not supported in this browser.');
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    noiseSuppression: true,
                    echoCancellation: true,
                    autoGainControl: true,
                    channelCount: 1,
                },
            });
            mediaStreamRef.current = stream;
            audioChunksRef.current = [];

            let recorder;
            try {
                recorder = new MediaRecorder(stream, { audioBitsPerSecond: 128000 });
            } catch {
                recorder = new MediaRecorder(stream);
            }
            mediaRecorderRef.current = recorder;

            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };

            recorder.onstop = () => {
                stopSilenceWatcher();
                stream.getTracks().forEach((track) => track.stop());
                mediaStreamRef.current = null;
                const audioBlob = new Blob(audioChunksRef.current, {
                    type: recorder.mimeType || 'audio/webm',
                });
                if (audioBlob.size > 0) {
                    sendVoiceAudio(audioBlob);
                } else {
                    setVoiceStatus('No audio captured. Please try again.');
                }
            };

            recorder.start(250);
            startSilenceWatcher(stream, recorder);
            setRecording(true);
            setVoiceStatus('Listening... Say items (e.g. "2 apples done") and pause to auto-stop!');
        } catch (err) {
            console.error(err);
            setVoiceStatus('Microphone permission denied or unavailable.');
        }
    };

    const filteredProducts = products.filter((product) => {
        const matchesCategory = filterCategory === '' || product.category === filterCategory;
        const query = searchQuery.trim().toLowerCase();
        const matchesSearch =
            (product.productname || '').toLowerCase().includes(query) ||
            (product.productid || '').toLowerCase().includes(query);
        return matchesCategory && matchesSearch;
    });

    return (
        <div className="billing-layout">
            <div className="billing-bill-card">
                <div className="billing-bill-header">
                    <h2 className="billing-card-title">Current Bill</h2>
                    <span className="billing-bill-no">Bill #{billno}</span>
                </div>

                <div className="voice-bill-box">
                    <button
                        type="button"
                        className={`voice-bill-btn ${recording ? 'recording' : ''}`}
                        disabled={voiceLoading}
                        onClick={handleVoiceBillClick}
                    >
                        {voiceLoading
                            ? 'Processing Voice...'
                            : recording
                            ? '⏹ Stop & Add to Bill'
                            : '🎙️ Voice Bill (EN / తెలుగు)'}
                    </button>
                    {voiceStatus && <p className="voice-bill-status">{voiceStatus}</p>}
                    {unmatchedPhrases.length > 0 && (
                        <div className="voice-teach-list">
                            {unmatchedPhrases.map((phrase) => (
                                <div key={phrase} className="voice-teach-row">
                                    <span className="voice-teach-label">
                                        Teach &ldquo;{phrase}&rdquo;:
                                    </span>
                                    <select
                                        value={teachTargets[phrase] || ''}
                                        onChange={(e) =>
                                            setTeachTargets((prev) => ({
                                                ...prev,
                                                [phrase]: e.target.value,
                                            }))
                                        }
                                    >
                                        <option value="">Select product...</option>
                                        {products.map((p) => (
                                            <option key={p.productid} value={p.productid}>
                                                {p.productname}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        type="button"
                                        className="btn-outline-edit"
                                        disabled={!teachTargets[phrase]}
                                        onClick={() => handleTeachPhrase(phrase)}
                                    >
                                        Save &amp; Add
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="billing-customer-field">
                    <label htmlFor="billing-customer-select">Select Customer (Optional)</label>
                    <select
                        id="billing-customer-select"
                        className="billing-select"
                        value={selectedcustomer}
                        onChange={(e) => setSelectedCustomer(e.target.value)}
                    >
                        <option value="none">Walk in</option>
                        {customers.map((customer) => {
                            return <option key={customer.customerid} value={customer.customerid}>{customer.customername}</option>
                        })}
                    </select>
                </div>

                <div className="billing-cart-body">
                    {cart.length === 0 ? (
                        <p className="billing-cart-empty">Click any product on the right to add it to this bill.</p>
                    ) : (
                        <table className="billing-cart-table">
                            <thead>
                                <tr>
                                    <th>Product</th>
                                    <th>Price</th>
                                    <th>Qty</th>
                                </tr>
                            </thead>
                            <tbody>
                                {cart.map((product) => (
                                    <tr key={product.productid}>
                                        <td>{product.productname}</td>
                                        <td>₹ {product.productprice}</td>
                                        <td>{product.count}</td>
                                        <td onClick={() => removefromcart(product.productid)}>❌</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>

                <div className="billing-summary">
                    <div className="billing-total-row">
                        <span>Total</span>
                        <span className="billing-total-amount">₹ {Number(total).toFixed(2)}</span>
                    </div>
                    <button
                        type="button"
                        className="billing-submit-btn"
                        onClick={() => { generatebill(); }}
                    >
                        Generate Bill
                    </button>
                </div>
            </div>

            <div className="billing-products-col">
                <div className="billing-search-row">
                    <div className="control-field">
                        <label htmlFor="billing-search-products">Search Products</label>
                        <input
                            id="billing-search-products"
                            type="text"
                            placeholder="Search products..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                    <div className="control-field">
                        <label htmlFor="billing-filter-category">Category</label>
                        <select
                            id="billing-filter-category"
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value)}
                        >
                            <option value="">All Categories</option>
                            {CATEGORIES.map((cat) => (
                                <option key={cat.value} value={cat.value}>{cat.label}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="billing-catalog-card">
                    <h2 className="billing-catalog-title">All Products ({filteredProducts.length})</h2>
                    {filteredProducts.length === 0 ? (
                        <p className="page-empty">No products found.</p>
                    ) : (
                        <div className="page-table-wrap">
                            <table className="page-table billing-catalog-table">
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Name</th>
                                        <th>Stock</th>
                                        <th>Expiry Date</th>
                                        <th>Price</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredProducts.map((product, index) => (
                                        <tr
                                            key={product.productid || product._id}
                                            className="billing-product-row"
                                            onClick={() => { addtocart(product); }}
                                        >
                                            <td>{index + 1}</td>
                                            <td>{product.productname}</td>
                                            <td>
                                                <span className={`stock-badge ${product.quantity <= 0 ? 'stock-low' : 'stock-ok'}`}>
                                                    {product.quantity} Units
                                                </span>
                                            </td>
                                            <td>{product.expirydate ? new Date(product.expirydate).toLocaleDateString() : '-'}</td>
                                            <td className="price-cell">₹ {Number(product.price).toFixed(2)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Billing;