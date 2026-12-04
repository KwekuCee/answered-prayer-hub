
export const AboutSection = () => {
    return (
        <section id="about" className="py-24 px-4 relative overflow-hidden bg-background">
            <div className="max-w-5xl mx-auto relative z-10 text-center animate-fade-up">
                <h2 className="text-3xl md:text-5xl font-display font-bold text-foreground mb-6">
                    What is <span className="bg-gradient-gold bg-clip-text text-transparent">Korle Bu Stands in Worship</span>?
                </h2>

                <div className="py-4 md:py-8 text-left mt-10">
                    <p className="text-lg md:text-xl text-muted-foreground font-body leading-relaxed mb-6">
                        <strong>KORLE BU STANDS IN WORSHIP 2026</strong>  is a community-wide worship
                        gathering birthed by the inspiration of the Holy Spirit and strategically
                        designed to bring together people from within the Korle Bu enclave and across
                        the city of Accra for a divine encounter with our Lord Jesus Christ in worship
                        and praise.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-12 text-center">
                        <a
                            href="/resources"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block p-8 rounded-2xl bg-card border border-border transition-all hover:shadow-lg duration-300"
                        >
                            <h3 className="text-2xl font-display font-bold text-foreground mb-2">Build your Faith</h3>
                        </a>

                        <a
                            href="https://chat.whatsapp.com/REPLACE_WITH_GROUP_LINK"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block p-8 rounded-2xl bg-card border border-border transition-all hover:shadow-lg duration-300"
                        >
                            <h3 className="text-2xl font-display font-bold text-foreground mb-2">Join any of our Worship Groups</h3>
                        </a>


                    </div>
                </div>
            </div>
        </section>
    );
};

export default AboutSection;
